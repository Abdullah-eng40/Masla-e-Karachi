import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("notifications wiring", () => {
  it("/notifications page renders NotificationsList, not ComingSoon", () => {
    const src = read("src/app/[locale]/notifications/page.tsx");
    expect(src).toContain("<NotificationsList");
    expect(src).not.toContain("ComingSoon");
  });

  it("[locale] layout mounts NotificationWatcher exactly once", () => {
    const src = read("src/app/[locale]/layout.tsx");
    expect(src.match(/<NotificationWatcher \/>/g)).toHaveLength(1);
  });
});
