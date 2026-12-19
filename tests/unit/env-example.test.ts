import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Phase 8: secrets and .env hygiene.
 *
 * - every variable the code reads is documented in .env.example (and no stale name is left there)
 * - the template holds no real value
 * - nothing secret is NEXT_PUBLIC_ (those values are copied into the browser for every visitor)
 * - no secret-looking value sits in any project file, and no value of the developer's own .env.local was copied elsewhere
 *
 * A failing check prints file paths and variable NAMES only, never a value.
 */

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".vercel", "coverage", "test-results"]);
const BINARY_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".ico", ".mp4", ".webm", ".woff", ".woff2", ".zip", ".pdf",
]);
/** Files the tools generate and .gitignore already excludes (for example tsconfig.tsbuildinfo after `npm run typecheck`). */
const GENERATED_FILE = /(\.tsbuildinfo|\.pem|\.log)$|^next-env\.d\.ts$/;
const MAX_FILE_BYTES = 2_000_000;
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".js", ".mjs"]);

/** Provided by Node / Next.js itself, not by the developer. */
const PLATFORM_VARIABLES = new Set(["NODE_ENV"]);

/** Names that must never carry a real value in the template and never be NEXT_PUBLIC_. */
const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|PRIVATE|SERVICE_ROLE|_KEY$)/;

/** SHA-256 of the text "abc": a public test vector used by a unit test, not a secret. */
const KNOWN_PUBLIC_HASHES = new Set(["ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"]);

/** Values that are clearly fake: CI, e2e and unit-test values, and "put your value here" placeholders in the docs. */
const FAKE_VALUE = /(test|ci-only|e2e|fake|dummy|example|placeholder|changeme|unit|another|yahan|your|here|replace)/i;

const SECRET_SHAPES: { name: string; pattern: RegExp }[] = [
  { name: "JWT (Supabase key shape)", pattern: /\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}/ },
  { name: "Resend API key", pattern: /\bre_[A-Za-z0-9]{20,}/ },
  { name: "Supabase sb_ key", pattern: /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{16,}/ },
  { name: "sk_ style key", pattern: /\bsk_(?:live|test)_[A-Za-z0-9]{16,}/ },
  { name: "Cloudflare Turnstile key", pattern: /\b0x4[A-Za-z0-9_-]{20,}/ },
];
const HEX64 = /\b[0-9a-f]{64}\b/gi;
const SECRET_ASSIGNMENT =
  /\b[A-Z][A-Z0-9_]*(?:SECRET|TOKEN|API_KEY|SERVICE_ROLE_KEY|PASSWORD)[A-Z0-9_]*\s*[:=]\s*["'`]?([A-Za-z0-9_+/=-]{20,})/;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name), out);
    } else if (entry.isFile()) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

function rel(file: string): string {
  return relative(ROOT, file).split(sep).join("/");
}

/** Every .env file except the blank template is private and never scanned or compared. */
function isPrivateEnvFile(file: string): boolean {
  const name = basename(file);
  return name.startsWith(".env") && name !== ".env.example";
}

function scannedTextFiles(): string[] {
  return walk(ROOT).filter((file) => {
    if (isPrivateEnvFile(file)) return false;
    if (basename(file) === "package-lock.json" || GENERATED_FILE.test(basename(file))) return false;
    if (BINARY_EXTENSIONS.has(extname(file).toLowerCase())) return false;
    return statSync(file).size <= MAX_FILE_BYTES;
  });
}

function sourceFiles(): string[] {
  const files = [...walk(join(ROOT, "src")), ...walk(join(ROOT, "scripts")), join(ROOT, "next.config.ts")];
  return files.filter((file) => SOURCE_EXTENSIONS.has(extname(file)) && existsSync(file));
}

function envNamesRead(text: string): string[] {
  const names = new Set<string>();
  for (const match of text.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) names.add(match[1] ?? "");
  for (const match of text.matchAll(/process\.env\[\s*["']([A-Z][A-Z0-9_]*)["']\s*\]/g)) names.add(match[1] ?? "");
  // Helpers that receive the variable name as a string: readWholeNumber("X"), readThreshold("X").
  for (const match of text.matchAll(/\bread(?:WholeNumber|Threshold)\(\s*["']([A-Z][A-Z0-9_]*)["']/g)) {
    names.add(match[1] ?? "");
  }
  names.delete("");
  return [...names];
}

function namesReadByCode(): Set<string> {
  const all = new Set<string>();
  for (const file of sourceFiles()) {
    for (const name of envNamesRead(readFileSync(file, "utf8"))) all.add(name);
  }
  return all;
}

/** name -> value written after the "=" in .env.example (only real assignment lines, not comments). */
function parseTemplate(): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of readFileSync(join(ROOT, ".env.example"), "utf8").split(/\r?\n/)) {
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    if (match) map.set(match[1] ?? "", (match[2] ?? "").trim());
  }
  return map;
}

function startsWithUseClient(text: string): boolean {
  return /^\s*(?:(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)\s*)*["']use client["']/.test(text);
}

describe(".env.example", () => {
  it("lists every environment variable the code reads", () => {
    const template = parseTemplate();
    const missing = [...namesReadByCode()].filter((name) => !PLATFORM_VARIABLES.has(name) && !template.has(name));
    expect(missing).toEqual([]);
  });

  it("has no stale name that no code reads any more", () => {
    const read = namesReadByCode();
    const stale = [...parseTemplate().keys()].filter((name) => !read.has(name));
    expect(stale).toEqual([]);
  });

  it("holds no real value: secret names are blank and no value is long", () => {
    const filled: string[] = [];
    for (const [name, value] of parseTemplate()) {
      if (value === "") continue;
      if (SECRET_NAME.test(name) || value.length > 20) filled.push(name);
    }
    expect(filled).toEqual([]);
  });

  it("is the only .env file that git can track", () => {
    const lines = readFileSync(join(ROOT, ".gitignore"), "utf8").split(/\r?\n/).map((line) => line.trim());
    const ignoreAll = lines.indexOf(".env*");
    const allowTemplate = lines.indexOf("!.env.example");
    expect(ignoreAll).toBeGreaterThanOrEqual(0);
    expect(allowTemplate).toBeGreaterThan(ignoreAll);
  });
});

describe("NEXT_PUBLIC_ variables and the browser", () => {
  it("no NEXT_PUBLIC_ name looks like a secret", () => {
    const names = new Set<string>();
    const places = [...sourceFiles(), join(ROOT, ".env.example"), join(ROOT, "vercel.json")];
    for (const file of places) {
      if (!existsSync(file)) continue;
      for (const match of readFileSync(file, "utf8").matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) names.add(match[0]);
    }
    const risky = [...names].filter((name) => /SECRET|TOKEN|PASSWORD|PRIVATE|SERVICE_ROLE/.test(name) || (/_KEY$/.test(name) && !/_SITE_KEY$/.test(name)));
    expect(names.size).toBeGreaterThan(0);
    expect(risky).toEqual([]);
  });

  it('files marked "use client" read only NEXT_PUBLIC_ variables, never the service key, never the server Supabase client', () => {
    const problems: string[] = [];
    for (const file of sourceFiles()) {
      const text = readFileSync(file, "utf8");
      if (!startsWithUseClient(text)) continue;
      for (const name of envNamesRead(text)) {
        if (name !== "NODE_ENV" && !name.startsWith("NEXT_PUBLIC_")) problems.push(`${rel(file)}: reads ${name}`);
      }
      if (text.includes("SUPABASE_SERVICE_ROLE_KEY")) problems.push(`${rel(file)}: mentions the service role key`);
      if (/from\s+["']@\/lib\/supabase\/server["']/.test(text)) problems.push(`${rel(file)}: imports the server Supabase client`);
    }
    expect(problems).toEqual([]);
  });
});

describe("no secret in the project files", () => {
  it("no secret-looking value in any file (the real .env files are never scanned)", () => {
    const found: string[] = [];
    for (const file of scannedTextFiles()) {
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, index) => {
        const where = `${rel(file)}:${index + 1}`;
        for (const shape of SECRET_SHAPES) {
          if (shape.pattern.test(line)) found.push(`${where} (${shape.name})`);
        }
        for (const hex of line.match(HEX64) ?? []) {
          if (!KNOWN_PUBLIC_HASHES.has(hex.toLowerCase())) found.push(`${where} (64-character hex, the shape of openssl rand -hex 32)`);
        }
        const assignment = SECRET_ASSIGNMENT.exec(line);
        if (assignment && !FAKE_VALUE.test(assignment[1] ?? "")) found.push(`${where} (secret variable with a real-looking value)`);
      });
    }
    expect(found).toEqual([]);
  });

  it.skipIf(!existsSync(join(ROOT, ".env.local")))(
    "no secret value of your own .env.local was copied into another file",
    () => {
      const secrets = new Map<string, string>();
      for (const line of readFileSync(join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
        const match = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
        if (!match) continue;
        const name = match[1] ?? "";
        const value = (match[2] ?? "").replace(/^["']|["']$/g, "");
        if (value.length >= 16 && SECRET_NAME.test(name) && !name.startsWith("NEXT_PUBLIC_")) secrets.set(name, value);
      }
      const leaks: string[] = [];
      for (const file of scannedTextFiles()) {
        const text = readFileSync(file, "utf8");
        for (const [name, value] of secrets) {
          if (text.includes(value)) leaks.push(`${rel(file)}: value of ${name}`);
        }
      }
      expect(leaks).toEqual([]);
    },
  );
});
