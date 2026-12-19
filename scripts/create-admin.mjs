#!/usr/bin/env node
// Prints the SQL that creates one admin account. The password is typed here, hashed here,
// and never stored in any file. Paste the printed SQL into the Supabase SQL editor.
//   node scripts/create-admin.mjs you@example.com [moderator|admin]
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

// Must stay identical to hashPassword() in src/lib/admin-auth.ts (a unit test checks this).
export function hashPassword(password) {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return ["scrypt", 16384, 8, 1, salt.toString("hex"), key.toString("hex")].join("$");
}

export function buildInsertSql(email, role, passwordHash) {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(cleanEmail)) throw new Error("That does not look like an e-mail address.");
  if (role !== "moderator" && role !== "admin") throw new Error("Role must be moderator or admin.");
  return (
    `insert into public.admin_users (email, password_hash, role)\n` +
    `values ('${cleanEmail}', '${passwordHash}', '${role}')\n` +
    `on conflict ((lower(email))) do update set password_hash = excluded.password_hash, role = excluded.role, is_active = true;`
  );
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const write = rl._writeToOutput;
    rl._writeToOutput = (text) => (text.includes(question) ? write.call(rl, text) : undefined);
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  const [email, role = "moderator"] = process.argv.slice(2);
  if (!email) {
    console.error("Usage: node scripts/create-admin.mjs you@example.com [moderator|admin]");
    process.exit(1);
  }
  const password = await askHidden("Password (min 12 characters): ");
  if (password.length < 12) {
    console.error("Password is too short.");
    process.exit(1);
  }
  const again = await askHidden("Type it again: ");
  if (again !== password) {
    console.error("The two passwords are different.");
    process.exit(1);
  }
  console.log("\nRun this in the Supabase SQL editor:\n");
  console.log(buildInsertSql(email, role, hashPassword(password)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
