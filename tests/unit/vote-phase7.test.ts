// Final touch, phase 7: harder to cheat with votes (no login): /64 IPv6 networks, per-network-per-complaint limit,
// a wait before a citizen fix can be confirmed, and a safe VOTER_HASH_SECRET.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { citizenFixMinReviewMinutes, CITIZEN_FIX_YES_THRESHOLD } from "@/lib/voting";
import { voteIpKey, voteNetworkOf, voterHash } from "@/lib/voter";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));
import { POST } from "@/app/api/affected/route";

const ID = "44444444-4444-4444-8444-444444444444";
let fake: FakeSupabase;
let nextIp = 10;
const freshIp = () => `203.0.113.${nextIp++}`;

beforeEach(() => {
  process.env.TRACKING_CODE_SECRET = "test-tracking-secret-test-tracking-secret-123";
  delete process.env.VOTER_HASH_SECRET;
  fake = new FakeSupabase();
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

const seed = (status: string, over: Record<string, unknown> = {}) =>
  fake.seed("complaints", [{ id: ID, status, verification_round: 0, after_photo_url: "x.jpg", ...over }]);
const row = () => fake.rows("complaints")[0];

async function cast(vote: string, opts: { ip?: string; cookie?: string } = {}) {
  const res = await POST(
    new NextRequest("http://localhost/api/affected", {
      method: "POST",
      body: JSON.stringify({ complaintId: ID, vote, turnstileToken: "t" }),
      headers: { "content-type": "application/json", "x-forwarded-for": opts.ip ?? freshIp(), ...(opts.cookie ? { cookie: `mek_did=${opts.cookie}` } : {}) },
    })
  );
  return { res, json: (await res.json()) as Record<string, unknown>, cookie: res.cookies.get("mek_did")?.value };
}

describe("IPv6 counts per /64 network", () => {
  it("every address of one /64 gives the same limit key, other networks and IPv4 stay separate", () => {
    const a = voteIpKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
    expect(voteIpKey("2001:0db8:0001:0002:1111:2222:3333:4444")).toBe(a);
    expect(voteIpKey("2001:DB8:1:2::1")).toBe(a);
    expect(voteIpKey("2001:db8:1:3::1")).not.toBe(a);
    expect(voteIpKey("203.0.113.5")).not.toBe(voteIpKey("203.0.113.6"));
  });

  it("normalises compressed forms and IPv4-mapped addresses", () => {
    expect(voteNetworkOf("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(voteNetworkOf("::1")).toBe("0:0:0:0::/64");
    expect(voteNetworkOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(voteNetworkOf("203.0.113.7")).toBe("203.0.113.7");
    expect(voteNetworkOf("unknown")).toBe("unknown");
    expect(voteIpKey("::ffff:203.0.113.7")).toBe(voteIpKey("203.0.113.7"));
  });
});

describe("VOTER_HASH_SECRET", () => {
  it("a short explicit secret is refused, a long one and an empty one work", () => {
    process.env.VOTER_HASH_SECRET = "short";
    expect(() => voterHash("dev")).toThrow(/too short/);
    process.env.VOTER_HASH_SECRET = "x".repeat(32);
    expect(voterHash("dev")).toMatch(/^[0-9a-f]{64}$/);
    process.env.VOTER_HASH_SECRET = "";
    expect(voterHash("dev")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("limit per network AND complaint", () => {
  it("two identities on one connection stop at 20 votes per hour on one complaint", async () => {
    seed("published");
    const ip = "198.51.100.20";
    const first = await cast("affected", { ip });
    const cookieA = first.cookie!;
    for (let i = 1; i < 12; i++) expect((await cast("affected", { ip, cookie: cookieA })).res.status).toBe(200);
    const second = await cast("affected", { ip }); // new device #2 for this IP
    const cookieB = second.cookie!;
    expect(second.res.status).toBe(200);
    for (let i = 0; i < 7; i++) expect((await cast("affected", { ip, cookie: cookieB })).res.status).toBe(200); // 12 + 1 + 7 = 20
    const blocked = await cast("affected", { ip, cookie: cookieB });
    expect(blocked.res.status).toBe(429);
    expect(String(blocked.json.error)).toContain("this network");
    expect(blocked.res.headers.get("retry-after")).toBe("3600");
  });

  it("another network is not affected", async () => {
    seed("published");
    expect((await cast("affected", { ip: "198.51.100.21" })).res.status).toBe(200);
  });
});

describe("citizen fix waits before it can be confirmed", () => {
  const minutesAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString();
  const claimRow = (m: number) => fake.seed("status_updates", [{ complaint_id: ID, status: "citizen_fix_pending_verification", created_at: minutesAgo(m) }]);
  const yesVotes = async (n: number) => {
    let last = await cast("yes");
    for (let i = 1; i < n; i++) last = await cast("yes");
    return last;
  };

  it("the default wait is 60 minutes in production, 0 elsewhere, and the env value wins", () => {
    expect(citizenFixMinReviewMinutes()).toBe(0);
    vi.stubEnv("NODE_ENV", "production");
    expect(citizenFixMinReviewMinutes()).toBe(60);
    vi.stubEnv("VOTE_CITIZEN_FIX_MIN_MINUTES", "15");
    expect(citizenFixMinReviewMinutes()).toBe(15);
    vi.stubEnv("VOTE_CITIZEN_FIX_MIN_MINUTES", "0");
    expect(citizenFixMinReviewMinutes()).toBe(0);
    vi.stubEnv("VOTE_CITIZEN_FIX_MIN_MINUTES", "abc");
    expect(citizenFixMinReviewMinutes()).toBe(60);
  });

  it("enough yes votes on a young claim are counted but do not confirm it; the first vote after the wait does", async () => {
    vi.stubEnv("VOTE_CITIZEN_FIX_MIN_MINUTES", "60");
    seed("citizen_fix_pending_verification");
    claimRow(10);
    const young = await yesVotes(CITIZEN_FIX_YES_THRESHOLD + 2);
    expect(young.res.status).toBe(200);
    expect(young.json.yes).toBe(CITIZEN_FIX_YES_THRESHOLD + 2);
    expect(young.json.statusChanged).toBe(false);
    expect(row().status).toBe("citizen_fix_pending_verification");

    fake.rows("status_updates")[0].created_at = minutesAgo(61);
    const later = await cast("yes");
    expect(later.json.statusChanged).toBe(true);
    expect(row().status).toBe("resolved_community");
  });

  it("'no' votes are never delayed", async () => {
    vi.stubEnv("VOTE_CITIZEN_FIX_MIN_MINUTES", "60");
    seed("citizen_fix_pending_verification");
    claimRow(1);
    for (let i = 0; i < 5; i++) await cast("no");
    expect(row().status).toBe("published");
  });

  it("an older claim without a timeline row is not delayed, and 0 switches the wait off", async () => {
    vi.stubEnv("VOTE_CITIZEN_FIX_MIN_MINUTES", "60");
    seed("citizen_fix_pending_verification");
    await yesVotes(CITIZEN_FIX_YES_THRESHOLD);
    expect(row().status).toBe("resolved_community");

    fake = new FakeSupabase();
    state.fake = fake;
    vi.stubEnv("VOTE_CITIZEN_FIX_MIN_MINUTES", "0");
    seed("citizen_fix_pending_verification");
    claimRow(1);
    await yesVotes(CITIZEN_FIX_YES_THRESHOLD);
    expect(row().status).toBe("resolved_community");
  });

  it("when the claim time cannot be read, the claim is NOT confirmed (the votes are kept)", async () => {
    vi.stubEnv("VOTE_CITIZEN_FIX_MIN_MINUTES", "60");
    seed("citizen_fix_pending_verification");
    const original = fake.from.bind(fake);
    vi.spyOn(fake, "from").mockImplementation((table: string) => {
      const q = original(table) as unknown as Record<string, unknown>;
      if (table !== "status_updates") return q as never;
      const broken = { select: () => broken, eq: () => broken, order: () => broken, limit: () => Promise.resolve({ data: null, error: { message: "db" } }), insert: () => Promise.resolve({ error: null }) };
      return broken as never;
    });
    const last = await yesVotes(CITIZEN_FIX_YES_THRESHOLD);
    expect(last.json.yes).toBe(CITIZEN_FIX_YES_THRESHOLD);
    expect(last.json.statusChanged).toBe(false);
    expect(row().status).toBe("citizen_fix_pending_verification");
  });
});
