import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { GET, POST } from "@/app/api/affected/route";
import { CITIZEN_FIX_YES_THRESHOLD } from "@/lib/voting";

const ID = "33333333-3333-4333-8333-333333333333";
let fake: FakeSupabase;
let nextIp = 10;

beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

function seedComplaint(over: Record<string, unknown> = {}) {
  fake.seed("complaints", [
    { id: ID, status: "citizen_fix_pending_verification", verification_round: 0, after_photo_url: "x.jpg", resolved_by: "citizen", ...over },
  ]);
}

const complaintRow = () => fake.rows("complaints")[0];
const freshIp = () => `203.0.113.${nextIp++}`;

async function castVote(body: unknown, opts: { ip?: string; cookie?: string } = {}) {
  const request = new NextRequest("http://localhost/api/affected", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": opts.ip ?? freshIp(),
      ...(opts.cookie ? { cookie: `mek_did=${opts.cookie}` } : {}),
    },
  });
  const response = await POST(request);
  return { response, json: (await response.json()) as Record<string, unknown>, cookie: response.cookies.get("mek_did")?.value };
}

/** Five different people (different IPs) all vote the same way. */
async function voteManyTimes(count: number, vote: "yes" | "no") {
  const results = [];
  for (let i = 0; i < count; i++) results.push(await castVote({ complaintId: ID, vote }));
  return results;
}

describe("POST /api/affected - input checks", () => {
  it("rejects a body that is not JSON, has a bad id or a bad vote", async () => {
    seedComplaint();
    expect((await castVote("not json")).response.status).toBe(400);
    expect((await castVote({ complaintId: "abc", vote: "yes" })).response.status).toBe(400);
    expect((await castVote({ complaintId: ID, vote: "maybe" })).response.status).toBe(400);
    expect((await castVote({ complaintId: ID })).json).toMatchObject({ ok: false, code: "INVALID_REQUEST" });
  });

  it("answers 404 for unknown, pending_review and rejected complaints (ids cannot be probed)", async () => {
    expect((await castVote({ complaintId: ID, vote: "yes" })).response.status).toBe(404);
    seedComplaint({ status: "pending_review" });
    expect((await castVote({ complaintId: ID, vote: "yes" })).response.status).toBe(404);
    complaintRow().status = "rejected";
    expect((await castVote({ complaintId: ID, vote: "affected" })).response.status).toBe(404);
  });

  it("answers 409 when voting is not open in the current status", async () => {
    seedComplaint({ status: "published" }); // nobody claimed a fix yet: no yes/no
    const yes = await castVote({ complaintId: ID, vote: "yes" });
    expect(yes.response.status).toBe(409);
    expect(yes.json.code).toBe("NOT_ALLOWED_STATE");

    complaintRow().status = "resolved_community"; // already solved: nobody is 'affected' any more
    expect((await castVote({ complaintId: ID, vote: "affected" })).response.status).toBe(409);
  });
});

describe("POST /api/affected - 'I am affected too'", () => {
  it("counts each visitor once, even if they press twice", async () => {
    seedComplaint({ status: "published" });
    const ip = freshIp();
    const first = await castVote({ complaintId: ID, vote: "affected" }, { ip });
    const second = await castVote({ complaintId: ID, vote: "affected" }, { ip, cookie: first.cookie });
    expect(first.json.affectedCount).toBe(1);
    expect(second.json.affectedCount).toBe(1);
    await castVote({ complaintId: ID, vote: "affected" }); // a different person
    expect(complaintRow().affected_count).toBe(2);
  });
});

describe("POST /api/affected - vote rounds and consensus", () => {
  it("first vote hands out a signed httpOnly device cookie, and the cookie is reused", async () => {
    seedComplaint();
    const ip = freshIp();
    const first = await castVote({ complaintId: ID, vote: "yes" }, { ip });
    expect(first.cookie).toMatch(/^[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/);
    const second = await castVote({ complaintId: ID, vote: "yes" }, { ip, cookie: first.cookie });
    expect(second.cookie).toBeUndefined(); // no new cookie for a known device
  });

  it("a visitor can switch yes -> no inside a round, and still counts only once", async () => {
    seedComplaint();
    const ip = freshIp();
    const first = await castVote({ complaintId: ID, vote: "yes" }, { ip });
    const second = await castVote({ complaintId: ID, vote: "no" }, { ip, cookie: first.cookie });
    expect(second.json).toMatchObject({ yes: 0, no: 1, userVote: "no" });
    expect(fake.rows("complaint_votes")).toHaveLength(1);
  });

  it("a citizen fix needs the higher yes threshold (10): 9 votes change nothing, the 10th confirms it", async () => {
    seedComplaint();
    expect(CITIZEN_FIX_YES_THRESHOLD).toBe(10);
    const results = await voteManyTimes(CITIZEN_FIX_YES_THRESHOLD, "yes");
    expect(results.slice(0, -1).every((r) => r.json.statusChanged === false)).toBe(true);
    expect(results[CITIZEN_FIX_YES_THRESHOLD - 1].json).toMatchObject({
      yes: CITIZEN_FIX_YES_THRESHOLD,
      status: "resolved_community",
      statusChanged: true,
    });
    expect(complaintRow()).toMatchObject({ status: "resolved_community", resolved_by: "community" });
    expect(fake.rows("status_updates")).toHaveLength(1);
  });

  it("5 no votes reject the citizen claim: back to published, after-photo removed", async () => {
    const STORED_PATH = `citizen_fix_after_photo/${ID}-11111111-1111-4111-8111-111111111111.jpg`;
    fake.files.push({ bucket: "complaint-media", path: STORED_PATH });
    seedComplaint({ after_photo_url: `https://fake.supabase.co/storage/v1/object/public/complaint-media/${STORED_PATH}` });
    const results = await voteManyTimes(5, "no");
    expect(results[4].json).toMatchObject({ no: 5, status: "published", statusChanged: true });
    expect(complaintRow()).toMatchObject({ status: "published", resolved_by: null, after_photo_url: null });
    // masla 16: the public file of the rejected claim is deleted from storage too
    expect(fake.files.some((f) => f.path === STORED_PATH)).toBe(false);
  });

  it("5 'no' votes on a department 'resolved' reopen it and start a NEW round", async () => {
    seedComplaint({ status: "resolved_department", resolved_by: "department", verification_round: 0 });
    const results = await voteManyTimes(5, "no");
    expect(results[4].json).toMatchObject({ status: "reopened", statusChanged: true });
    expect(complaintRow()).toMatchObject({ status: "reopened", verification_round: 1, resolved_by: null });
  });

  it("votes of the old round do not count against the department's next 'resolved'", async () => {
    seedComplaint({ status: "resolved_department", resolved_by: "department", verification_round: 0 });
    await voteManyTimes(5, "no"); // -> reopened, round 1

    // Department says "resolved" again (this is what the official update does).
    Object.assign(complaintRow(), { status: "resolved_department", resolved_by: "department" });

    const afterFour = await voteManyTimes(4, "no");
    expect(afterFour.every((r) => r.json.statusChanged === false)).toBe(true);
    expect(afterFour[3].json).toMatchObject({ no: 4 }); // only round-1 votes; the 5 old ones are ignored
    expect(complaintRow().status).toBe("resolved_department");

    const fifth = (await voteManyTimes(1, "no"))[0];
    expect(fifth.json).toMatchObject({ status: "reopened", statusChanged: true });
    expect(complaintRow().verification_round).toBe(2);
    expect(new Set(fake.rows("complaint_votes").map((v) => v.round))).toEqual(new Set([0, 1]));
  });

  it("a 'yes' on a department 'resolved' never changes anything (only 'no' can reopen)", async () => {
    seedComplaint({ status: "resolved_department", verification_round: 0 });
    const results = await voteManyTimes(6, "yes");
    expect(results.every((r) => r.json.statusChanged === false)).toBe(true);
    expect(complaintRow().status).toBe("resolved_department");
  });
});

describe("POST /api/affected - abuse limits", () => {
  it("allows only a few brand-new devices per IP per day (one IP can never reach the threshold)", async () => {
    seedComplaint();
    const ip = "198.51.100.44";
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await castVote({ complaintId: ID, vote: "yes" }, { ip })).response.status);
    expect(statuses).toEqual([200, 200, 429, 429]);
    expect(complaintRow().status).toBe("citizen_fix_pending_verification");
  });

  it("stops one visitor from flip-flopping on one complaint (12 per hour)", async () => {
    seedComplaint();
    const ip = freshIp();
    const first = await castVote({ complaintId: ID, vote: "yes" }, { ip });
    const codes = [first.response.status];
    for (let i = 0; i < 12; i++) {
      codes.push((await castVote({ complaintId: ID, vote: i % 2 ? "yes" : "no" }, { ip, cookie: first.cookie })).response.status);
    }
    expect(codes.slice(0, 12).every((c) => c === 200)).toBe(true);
    expect(codes[12]).toBe(429);
  });

  it("fails closed (503-style refusal, no vote saved) when the rate-limit table is broken", async () => {
    seedComplaint();
    fake.failNext("rate_limit_hits", "insert");
    const { response } = await castVote({ complaintId: ID, vote: "yes" });
    expect(response.status).toBe(503);
    expect(fake.rows("complaint_votes")).toHaveLength(0);
  });
});

describe("GET /api/affected", () => {
  const get = (query: string, cookie?: string) =>
    GET(new NextRequest(`http://localhost/api/affected${query}`, { headers: cookie ? { cookie: `mek_did=${cookie}` } : {} }));

  it("returns the current counts and never sets a cookie", async () => {
    seedComplaint();
    await voteManyTimes(2, "yes");
    const response = await get(`?complaintId=${ID}`);
    expect(await response.json()).toMatchObject({ ok: true, yes: 2, no: 0, userVote: null });
    expect(response.cookies.get("mek_did")).toBeUndefined();
  });

  it("answers 404 for a bad id or a complaint that is not public", async () => {
    expect((await get("?complaintId=nope")).status).toBe(404);
    seedComplaint({ status: "pending_review" });
    expect((await get(`?complaintId=${ID}`)).status).toBe(404);
  });
});

describe("POST /api/affected - vote burst alert", () => {
  const alerts = () => fake.rows("contact_messages").filter((m) => String(m.message).startsWith("Possible vote burst:"));

  it("a burst of yes votes puts ONE line in the moderators' inbox, and the vote flow is unchanged", async () => {
    seedComplaint();
    const results = await voteManyTimes(9, "yes"); // 8th and 9th vote are both inside the burst window
    expect(alerts()).toHaveLength(1);
    expect(results.every((r) => r.response.status === 200)).toBe(true);
    expect(results.every((r) => r.json.statusChanged === false && r.json.status === "citizen_fix_pending_verification")).toBe(true);
    expect(results[8].json).toMatchObject({ ok: true, yes: 9, no: 0 });
    expect(complaintRow().status).toBe("citizen_fix_pending_verification");
    expect(alerts()[0]).toMatchObject({ kind: "general", complaint_id: ID, complaint_ref: ID });
  });

  it("no voter hash, device id or IP is ever written to the alert", async () => {
    seedComplaint();
    await voteManyTimes(8, "yes");
    const text = JSON.stringify(alerts());
    for (const vote of fake.rows("complaint_votes")) expect(text).not.toContain(String(vote.voter_hash));
    expect(text).not.toContain("203.0.113.");
    expect(alerts()[0]).not.toHaveProperty("ip_hash");
  });

  it("the 10th vote still confirms the claim, and the alert stays at one", async () => {
    seedComplaint();
    const results = await voteManyTimes(CITIZEN_FIX_YES_THRESHOLD, "yes");
    expect(results[CITIZEN_FIX_YES_THRESHOLD - 1].json).toMatchObject({ status: "resolved_community", statusChanged: true });
    expect(alerts()).toHaveLength(1);
  });

  it("slow votes (hours apart) do not trigger an alert", async () => {
    seedComplaint();
    const hour = 60 * 60 * 1000;
    fake.seed(
      "complaint_votes",
      Array.from({ length: 8 }, (_, i) => ({
        complaint_id: ID,
        voter_hash: `old${i}`,
        vote_group: "confirmation",
        vote: "yes",
        round: 0,
        created_at: new Date(Date.now() - (i + 1) * hour).toISOString(),
      }))
    );
    const result = await castVote({ complaintId: ID, vote: "yes" });
    expect(result.json).toMatchObject({ ok: true, yes: 9 });
    expect(alerts()).toHaveLength(0);
  });

  it("fewer than 8 yes votes never alert", async () => {
    seedComplaint();
    await voteManyTimes(7, "yes");
    expect(alerts()).toHaveLength(0);
  });

  it("yes votes that only challenge a department 'resolved' never alert", async () => {
    seedComplaint({ status: "resolved_department" });
    await voteManyTimes(9, "yes");
    expect(alerts()).toHaveLength(0);
  });

  it("helper fix flow is unchanged: the claim is still completed and the helper credit stays", async () => {
    const HELPER = "44444444-4444-4444-8444-444444444444";
    seedComplaint({ solved_by_helper_id: HELPER });
    fake.seed("helper_claims", [{ id: "55555555-5555-4555-8555-555555555555", complaint_id: ID, helper_id: HELPER, status: "active" }]);
    const results = await voteManyTimes(CITIZEN_FIX_YES_THRESHOLD, "yes");
    expect(results[CITIZEN_FIX_YES_THRESHOLD - 1].json).toMatchObject({ status: "resolved_community", statusChanged: true });
    expect(complaintRow().solved_by_helper_id).toBe(HELPER);
    expect(fake.rows("helper_claims")[0].status).toBe("completed");
    expect(alerts()).toHaveLength(1);
  });

  it("a problem while writing the alert never changes the vote result", async () => {
    seedComplaint();
    fake.failNext("contact_messages", "insert");
    const results = await voteManyTimes(8, "yes");
    expect(results.every((r) => r.response.status === 200 && r.json.ok === true)).toBe(true);
    expect(results[7].json).toMatchObject({ yes: 8, statusChanged: false });
  });
});
