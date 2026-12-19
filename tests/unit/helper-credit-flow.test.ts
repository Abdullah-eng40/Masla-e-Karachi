import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { GET as getComplaint, PATCH } from "@/app/api/complaints/[id]/route";
import { POST as vote } from "@/app/api/affected/route";
import { GET as cron } from "@/app/api/cron/overdue/route";
import { hashHelperToken } from "@/lib/helper-token";
import { hashOfficerToken } from "@/lib/official-token";
import { CITIZEN_FIX_YES_THRESHOLD } from "@/lib/voting";

const ID = "dddddddd-0000-4000-8000-000000000001";
const AUTH_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const H1 = "11111111-0000-4000-8000-000000000001";
const H2 = "11111111-0000-4000-8000-000000000002";
const TOKEN1 = "mek_help_flow_token_one";
const TOKEN2 = "mek_help_flow_token_two";
const OFFICER_TOKEN = "officer-flow-token";
const PHOTO = `citizen_fix_after_photo/${ID}-11111111-1111-4111-8111-111111111111.jpg`;

let fake: FakeSupabase;
let nextIp = 10;
const freshIp = () => `203.0.113.${nextIp++}`;

function stubTurnstile(success = true) {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success }), { status: 200 })));
}

beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  fake.seed("helper_profiles", [
    { id: H1, slug: "green-karachi", name_en: "Green Karachi", name_ur: "گرین کراچی", helper_type: "ngo", is_verified: true, is_active: true },
    { id: H2, slug: "ali-khan", name_en: "Ali Khan", name_ur: "علی خان", helper_type: "individual", is_verified: true, is_active: true },
  ]);
  fake.seed("helper_credentials", [
    { id: "k1", helper_id: H1, label: "green", token_hash: hashHelperToken(TOKEN1), is_active: true },
    { id: "k2", helper_id: H2, label: "ali", token_hash: hashHelperToken(TOKEN2), is_active: true },
  ]);
  fake.seed("officer_credentials", [
    { id: "o1", label: "KMC", authority_id: AUTH_ID, token_hash: hashOfficerToken(OFFICER_TOKEN), is_active: true },
  ]);
  fake.seed("complaints", [
    { id: ID, status: "published", verification_round: 0, is_sensitive: false, authority_id: AUTH_ID, solved_by_helper_id: null },
  ]);
  fake.files.push({ bucket: "complaint-media", path: PHOTO });
  stubTurnstile(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const complaint = () => fake.rows("complaints")[0];
const claims = () => fake.rows("helper_claims");

function seedClaim(helperId: string, over: Record<string, unknown> = {}) {
  fake.seed("helper_claims", [
    {
      id: `claim-${claims().length + 1}`,
      complaint_id: ID,
      helper_id: helperId,
      status: "active",
      claimed_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
      closed_at: null,
      ...over,
    },
  ]);
}

const fix = (token: string | null, body: Record<string, unknown> = {}, ip = freshIp()) =>
  PATCH(
    new NextRequest(`http://localhost/api/complaints/${ID}`, {
      method: "PATCH",
      body: JSON.stringify({ action: "citizen_mark_fixed", afterPhotoPath: PHOTO, turnstileToken: "good", ...body }),
      headers: { "content-type": "application/json", "x-forwarded-for": ip, ...(token !== null ? { "x-helper-token": token } : {}) },
    }),
    { params: Promise.resolve({ id: ID }) }
  );

const departmentResolve = () =>
  PATCH(
    new NextRequest(`http://localhost/api/complaints/${ID}`, {
      method: "PATCH",
      body: JSON.stringify({ action: "department_update", status: "resolved_department" }),
      headers: { "content-type": "application/json", "x-forwarded-for": freshIp(), "x-official-token": OFFICER_TOKEN },
    }),
    { params: Promise.resolve({ id: ID }) }
  );

const castVote = (v: "yes" | "no") =>
  vote(
    new NextRequest("http://localhost/api/affected", {
      method: "POST",
      body: JSON.stringify({ complaintId: ID, vote: v, turnstileToken: "good" }),
      headers: { "content-type": "application/json", "x-forwarded-for": freshIp() },
    })
  );

async function voteMany(count: number, v: "yes" | "no") {
  for (let i = 0; i < count; i++) expect((await castVote(v)).status).toBe(200);
}

const getJson = async () => {
  const res = await getComplaint(new NextRequest(`http://localhost/api/complaints/${ID}`), { params: Promise.resolve({ id: ID }) });
  return (await res.json()) as { complaint: { solvedBy: { slug: string } | null; activeClaim: { helper: { slug: string } } | null } };
};

describe("helper credit flow (masla 10)", () => {
  it("1) claim -> fix -> enough yes votes -> credit and completed claim", async () => {
    seedClaim(H1);
    const res = await fix(TOKEN1);
    expect(res.status).toBe(200);
    expect(complaint().status).toBe("citizen_fix_pending_verification");
    expect(complaint().solved_by_helper_id).toBe(H1);
    expect(claims()[0].status).toBe("active"); // still running while the community votes
    expect((await getJson()).complaint.solvedBy).toBeNull(); // not "solved" yet
    expect((await getJson()).complaint.activeClaim?.helper.slug).toBe("green-karachi");

    await voteMany(CITIZEN_FIX_YES_THRESHOLD, "yes");
    expect(complaint().status).toBe("resolved_community");
    expect(complaint().solved_by_helper_id).toBe(H1);
    expect(claims()[0].status).toBe("completed");
    expect(claims()[0].closed_at).toBeTruthy();
    expect((await getJson()).complaint.solvedBy?.slug).toBe("green-karachi");
  });

  it("2) claim -> fix -> enough no votes -> credit removed and claim rejected", async () => {
    seedClaim(H1);
    expect((await fix(TOKEN1)).status).toBe(200);
    await voteMany(5, "no");
    expect(complaint().status).toBe("published");
    expect(complaint().solved_by_helper_id).toBeNull();
    expect(claims()[0].status).toBe("rejected");
    expect((await getJson()).complaint.solvedBy).toBeNull();
  });

  it("3) an officer resolves in the middle -> the department gets the credit, claim superseded", async () => {
    seedClaim(H1);
    expect((await fix(TOKEN1)).status).toBe(200);
    expect((await departmentResolve()).status).toBe(200);
    expect(complaint().status).toBe("resolved_department");
    expect(complaint().resolved_by).toBe("department");
    expect(complaint().solved_by_helper_id).toBeNull();
    expect(claims()[0].status).toBe("superseded");
  });

  it("4) without a token the old anonymous flow works exactly as before", async () => {
    const res = await fix(null);
    expect(res.status).toBe(200);
    expect(complaint().status).toBe("citizen_fix_pending_verification");
    expect(complaint().resolved_by).toBe("community");
    expect(complaint().solved_by_helper_id).toBeNull();
    expect(claims()).toHaveLength(0);
    await voteMany(CITIZEN_FIX_YES_THRESHOLD, "yes");
    expect(complaint().status).toBe("resolved_community");
    expect((await getJson()).complaint.solvedBy).toBeNull();
  });

  it("5) a WRONG helper token is 401 and is never treated as anonymous", async () => {
    const res = await fix("not-a-real-token");
    expect(res.status).toBe(401);
    expect(complaint().status).toBe("published");
    expect(claims()).toHaveLength(0);
    // an empty header is a wrong token too
    expect((await fix("")).status).toBe(401);
  });
});

describe("helper credit flow - edge cases", () => {
  it("a helper who fixed without claiming first gets a claim made for them", async () => {
    expect((await fix(TOKEN1)).status).toBe(200);
    expect(claims()).toHaveLength(1);
    expect(claims()[0]).toMatchObject({ helper_id: H1, complaint_id: ID, status: "active" });
    await voteMany(CITIZEN_FIX_YES_THRESHOLD, "yes");
    expect(claims()[0].status).toBe("completed");
  });

  it("another helper's active claim -> 409 for a different helper and for an anonymous fix", async () => {
    seedClaim(H1);
    const other = await fix(TOKEN2);
    expect(other.status).toBe(409);
    expect(((await other.json()) as { code: string }).code).toBe("CLAIMED_BY_OTHER");
    expect((await fix(null)).status).toBe(409);
    expect(complaint().status).toBe("published");
    expect(claims()).toHaveLength(1);
  });

  it("a claim whose time is up does not block a fix", async () => {
    seedClaim(H1, { expires_at: new Date(Date.now() - 1000).toISOString() });
    expect((await fix(null)).status).toBe(200);
    expect(claims()[0].status).toBe("expired");
  });

  it("an old expired claim of another helper is not turned into credit", async () => {
    seedClaim(H2, { status: "expired", closed_at: new Date().toISOString() });
    expect((await fix(TOKEN1)).status).toBe(200);
    await voteMany(CITIZEN_FIX_YES_THRESHOLD, "yes");
    const old = claims().find((c) => c.helper_id === H2);
    const mine = claims().find((c) => c.helper_id === H1);
    expect(old?.status).toBe("expired");
    expect(mine?.status).toBe("completed");
  });

  it("a sensitive complaint cannot be fixed by a helper and gets no claim", async () => {
    complaint().is_sensitive = true;
    expect((await fix(TOKEN1)).status).toBe(403);
    expect(claims()).toHaveLength(0);
  });

  it("a failed fix does not leave a claim behind", async () => {
    fake.failNext("complaints", "update", "boom");
    expect((await fix(TOKEN1)).status).toBe(500);
    expect(claims().every((c) => c.status !== "active")).toBe(true);
    expect(complaint().status).toBe("published");
  });

  it("a database problem while checking the token is 500, not 401", async () => {
    fake.failNext("helper_credentials", "select", "db down");
    expect((await fix(TOKEN1)).status).toBe(500);
  });

  it("GET never exposes tokens and hides helper info on sensitive complaints", async () => {
    seedClaim(H1);
    const body = JSON.stringify(await getJson());
    expect(body).not.toContain(TOKEN1);
    expect(body).not.toContain("token_hash");
    complaint().is_sensitive = true;
    const sensitive = (await getJson()).complaint;
    expect(sensitive.activeClaim).toBeNull();
    expect(sensitive.solvedBy).toBeNull();
  });
});

describe("overdue cron and helper claims", () => {
  const callCron = () => {
    vi.stubEnv("CRON_SECRET", "cron-secret");
    return cron(new NextRequest("http://localhost/api/cron/overdue", { headers: { authorization: "Bearer cron-secret" } }));
  };

  it("expires claims whose time is up, writes a note and reports claimsExpired", async () => {
    seedClaim(H1, { expires_at: new Date(Date.now() - 1000).toISOString() });
    const res = await callCron();
    expect(res.status).toBe(200);
    expect(((await res.json()) as { claimsExpired: number }).claimsExpired).toBe(1);
    expect(claims()[0].status).toBe("expired");
    expect(fake.rows("status_updates").some((u) => u.complaint_id === ID && u.status === "helper_claim_expired")).toBe(true);
  });

  it("a problem with the claims never fails the overdue check", async () => {
    fake.rpcResults["run_overdue_check"] = [];
    const original = fake.rpc.bind(fake);
    fake.rpc = (name: string, args: unknown) =>
      name === "expire_helper_claims" ? Promise.resolve({ data: null, error: { message: "boom" } }) : original(name, args);
    const res = await callCron();
    expect(res.status).toBe(200);
    expect(((await res.json()) as { claimsExpired: number }).claimsExpired).toBe(0);
  });
});
