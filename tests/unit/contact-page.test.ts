import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(join(process.cwd(), "src/app/[locale]/contact/page.tsx"), "utf8");

describe("contact page", () => {
  it("renders ContactForm", () => {
    expect(page).toContain('import ContactForm');
    expect(page).toContain("<ContactForm");
  });

  it("understands the ?type=false link from the complaint page", () => {
    expect(page).toContain('type === "false"');
    expect(page).toContain('"false_complaint"');
  });
});

describe("ContactForm", () => {
  it("is a real <form> that posts to /api/contact", () => {
    const form = readFileSync(join(process.cwd(), "src/app/[locale]/contact/ContactForm.tsx"), "utf8");
    expect(form).toContain("<form");
    expect(form).toContain('type="submit"');
    expect(form).toContain('"/api/contact"');
  });
});

describe("ContactForm human check", () => {
  it("shows Turnstile and sends the token to /api/contact", () => {
    const form = readFileSync(join(process.cwd(), "src/app/[locale]/contact/ContactForm.tsx"), "utf8");
    expect(form).toContain("<Turnstile");
    expect(form).toContain("turnstileToken");
  });
});
