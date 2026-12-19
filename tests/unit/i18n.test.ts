import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import ur from "@/messages/ur.json";
import { formatMessage, getMessages } from "@/messages";

type Tree = { [key: string]: string | Tree };

/** "a.b.c" style list of every text in a message file. */
function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out[path] = value;
    else Object.assign(out, flatten(value, path));
  }
  return out;
}

const flatEn = flatten(en as Tree);
const flatUr = flatten(ur as Tree);
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("en.json / ur.json parity", () => {
  it("have exactly the same keys", () => {
    const enKeys = Object.keys(flatEn);
    const urKeys = Object.keys(flatUr);
    expect(enKeys.filter((k) => !(k in flatUr)), "keys missing in ur.json").toEqual([]);
    expect(urKeys.filter((k) => !(k in flatEn)), "keys missing in en.json").toEqual([]);
  });

  it("have no empty texts", () => {
    expect(Object.entries(flatEn).filter(([, v]) => v.trim() === "").map(([k]) => k)).toEqual([]);
    expect(Object.entries(flatUr).filter(([, v]) => v.trim() === "").map(([k]) => k)).toEqual([]);
  });

  it("use the same {placeholders} in both languages", () => {
    const mismatched = Object.keys(flatEn)
      .filter((key) => key in flatUr && placeholders(flatEn[key]).join() !== placeholders(flatUr[key]).join())
      .map((key) => `${key}: en ${JSON.stringify(placeholders(flatEn[key]))} vs ur ${JSON.stringify(placeholders(flatUr[key]))}`);
    expect(mismatched).toEqual([]);
  });
});

describe("getMessages / formatMessage", () => {
  it("returns the right dictionary and falls back to English", () => {
    expect(getMessages("ur")).toBe(ur);
    expect(getMessages("en")).toBe(en);
    expect(getMessages("fr")).toBe(en);
  });

  it("replaces placeholders and leaves unknown ones alone", () => {
    expect(formatMessage("{count} days ago", { count: 3 })).toBe("3 days ago");
    expect(formatMessage("Hello {name}, {missing}", { name: "Ali" })).toBe("Hello Ali, {missing}");
  });
});
