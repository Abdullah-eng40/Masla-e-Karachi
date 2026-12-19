import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { checkRateLimit, checkRateLimitCost, peekRateLimit, purgeOldHits, RATE_LIMIT_KEEP_MS } from "@/lib/rate-limit";

const HOUR = 60 * 60 * 1000;
const opts = { key: "complaint:abc", limit: 3, windowMs: HOUR };

let fake: FakeSupabase;

beforeEach(() => {
  fake = new FakeSupabase();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-28T12:00:00Z"));
  vi.spyOn(Math, "random").mockReturnValue(0.5); // no random cleanup unless a test wants it
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("checkRateLimit", () => {
  it("lets requests through until the limit, then blocks the next one", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await checkRateLimit(fake.asClient(), opts));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
  });

  it("removes the row of a blocked attempt, so hammering never extends the lockout", async () => {
    for (let i = 0; i < 10; i++) await checkRateLimit(fake.asClient(), opts);
    expect(fake.rows("rate_limit_hits")).toHaveLength(3);
  });

  it("keeps every key separate", async () => {
    for (let i = 0; i < 3; i++) await checkRateLimit(fake.asClient(), opts);
    const other = await checkRateLimit(fake.asClient(), { ...opts, key: "complaint:other" });
    expect(other.allowed).toBe(true);
  });

  it("forgets hits that are older than the window", async () => {
    for (let i = 0; i < 3; i++) await checkRateLimit(fake.asClient(), opts);
    expect((await checkRateLimit(fake.asClient(), opts)).allowed).toBe(false);

    vi.setSystemTime(new Date("2026-09-28T13:00:01Z")); // just over one hour later
    expect((await checkRateLimit(fake.asClient(), opts)).allowed).toBe(true);
  });

  it("fails CLOSED by default when the table cannot be written", async () => {
    fake.failNext("rate_limit_hits", "insert");
    const result = await checkRateLimit(fake.asClient(), opts);
    expect(result).toEqual({ allowed: false, remaining: 0, unavailable: true });
  });

  it("fails OPEN only when the caller asks for it", async () => {
    fake.failNext("rate_limit_hits", "insert");
    const result = await checkRateLimit(fake.asClient(), { ...opts, onError: "open" });
    expect(result).toMatchObject({ allowed: true, unavailable: true });
  });

  it("does not leave a phantom hit behind when counting fails", async () => {
    fake.failNext("rate_limit_hits", "select");
    const result = await checkRateLimit(fake.asClient(), opts);
    expect(result.allowed).toBe(false);
    expect(result.unavailable).toBe(true);
    expect(fake.rows("rate_limit_hits")).toHaveLength(0);
  });

  it("sometimes cleans up old rows by itself", async () => {
    fake.seed("rate_limit_hits", [{ bucket_key: "old", created_at: new Date(Date.now() - 3 * 24 * HOUR).toISOString() }]);
    vi.spyOn(Math, "random").mockReturnValue(0); // below the 1% chance
    await checkRateLimit(fake.asClient(), opts);
    expect(fake.rows("rate_limit_hits").some((r) => r.bucket_key === "old")).toBe(false);
  });
});

describe("peekRateLimit", () => {
  it("never writes a row", async () => {
    await peekRateLimit(fake.asClient(), opts);
    await peekRateLimit(fake.asClient(), opts);
    expect(fake.rows("rate_limit_hits")).toHaveLength(0);
  });

  it("reports blocked once the limit is used up", async () => {
    for (let i = 0; i < 3; i++) await checkRateLimit(fake.asClient(), opts);
    expect(await peekRateLimit(fake.asClient(), opts)).toEqual({ allowed: false, remaining: 0 });
  });

  it("fails closed when the table is broken", async () => {
    fake.failNext("rate_limit_hits", "select");
    expect(await peekRateLimit(fake.asClient(), opts)).toMatchObject({ allowed: false, unavailable: true });
  });
});

describe("purgeOldHits", () => {
  it("deletes only rows older than the keep time and returns how many", async () => {
    const old = new Date(Date.now() - RATE_LIMIT_KEEP_MS - 1000).toISOString();
    const fresh = new Date(Date.now() - HOUR).toISOString();
    fake.seed("rate_limit_hits", [
      { bucket_key: "a", created_at: old },
      { bucket_key: "b", created_at: old },
      { bucket_key: "c", created_at: fresh },
    ]);
    expect(await purgeOldHits(fake.asClient())).toBe(2);
    expect(fake.rows("rate_limit_hits").map((r) => r.bucket_key)).toEqual(["c"]);
  });

  it("returns 0 and never throws when the delete fails", async () => {
    fake.failNext("rate_limit_hits", "delete");
    await expect(purgeOldHits(fake.asClient())).resolves.toBe(0);
  });
});

describe("checkRateLimitCost", () => {
  const costOpts = { key: "lookup:abc", limit: 10, windowMs: HOUR };
  const ownRows = (key = costOpts.key) => fake.rows("rate_limit_hits").filter((r) => r.bucket_key === key);

  it("writes `cost` rows in ONE insert and counts them", async () => {
    const client = fake.asClient() as unknown as { from: (table: string) => { insert: (...args: unknown[]) => unknown } };
    let inserts = 0;
    const from = client.from.bind(client);
    client.from = (table: string) => {
      const builder = from(table);
      const insert = builder.insert.bind(builder);
      builder.insert = (...args: unknown[]) => {
        inserts += 1;
        return insert(...args);
      };
      return builder;
    };
    const result = await checkRateLimitCost(client as never, { ...costOpts, cost: 4 });
    expect(result).toEqual({ allowed: true, remaining: 6 });
    expect(inserts).toBe(1);
    expect(ownRows()).toHaveLength(4);
  });

  it("allows requests until the units are used up, then refuses the one that goes over", async () => {
    const results = [];
    for (let i = 0; i < 3; i++) results.push(await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 4 }));
    expect(results.map((r) => r.allowed)).toEqual([true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([6, 2, 0]);
    // a smaller request that still fits is allowed afterwards (the refused one left nothing behind)
    expect((await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 2 })).allowed).toBe(true);
    expect(ownRows()).toHaveLength(10);
  });

  it("removes exactly the rows of the refused request and nobody else's", async () => {
    await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 8 });
    await checkRateLimit(fake.asClient(), { ...costOpts, key: "lookup:other" });
    const before = ownRows().map((r) => r.id);
    const refused = await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 5 });
    expect(refused).toEqual({ allowed: false, remaining: 0 });
    expect(ownRows().map((r) => r.id)).toEqual(before);
    expect(ownRows("lookup:other")).toHaveLength(1);
  });

  it("refuses a cost larger than the whole limit without writing anything (and without calling it a limiter failure)", async () => {
    const result = await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 11 });
    expect(result).toEqual({ allowed: false, remaining: 0 });
    expect(result.unavailable).toBeUndefined();
    expect(fake.rows("rate_limit_hits")).toHaveLength(0);
  });

  it("a cost equal to the limit is allowed once", async () => {
    expect((await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 10 })).allowed).toBe(true);
    expect((await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 1 })).allowed).toBe(false);
  });

  it("treats a cost below 1 or a broken number as 1", async () => {
    await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 0 });
    await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: Number.NaN });
    expect(ownRows()).toHaveLength(2);
  });

  it("forgets rows that are older than the window", async () => {
    await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 10 });
    expect((await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 1 })).allowed).toBe(false);
    vi.setSystemTime(new Date("2026-09-28T13:00:01Z"));
    expect((await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 5 })).allowed).toBe(true);
  });

  it("fails CLOSED by default when the rows cannot be written, and writes nothing", async () => {
    fake.failNext("rate_limit_hits", "insert");
    const result = await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 3 });
    expect(result).toEqual({ allowed: false, remaining: 0, unavailable: true });
    expect(fake.rows("rate_limit_hits")).toHaveLength(0);
  });

  it("fails CLOSED when counting fails, and leaves no phantom rows behind", async () => {
    fake.failNext("rate_limit_hits", "select");
    const result = await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 3 });
    expect(result).toMatchObject({ allowed: false, unavailable: true });
    expect(fake.rows("rate_limit_hits")).toHaveLength(0);
  });

  it("fails OPEN only when the caller asks for it", async () => {
    fake.failNext("rate_limit_hits", "insert");
    expect(await checkRateLimitCost(fake.asClient(), { ...costOpts, cost: 3, onError: "open" })).toMatchObject({ allowed: true, unavailable: true });
  });
});
