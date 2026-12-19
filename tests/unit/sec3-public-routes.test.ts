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
import { GET as getVotes, POST as postVote } from "@/app/api/affected/route";
import { POST as contact } from "@/app/api/contact/route";
import { POST as track } from "@/app/api/track/route";
import { hashOfficerToken } from "@/lib/official-token";
import { hashHelperToken } from "@/lib/helper-token";
import { getClientIp, hashIp, hashTrackingCode } from "@/lib/tracking-code";

// SEC-3 (T21): public write/read routes.

const AUTH = "aaaaaaaa-0000-4000-8000-000000000001";
const ID = "dddddddd-0000-4000-8000-000000000001";
const ID_SENSITIVE = "dddddddd-0000-4000-8000-000000000002";
const ID_PENDING = "dddddddd-0000-4000-8000-000000000003";
const OFFICER = "mek_off_sec3_token";
const HELPER_PARTY = "mek_help_party_sec3";
const HELPER_ID = "11111111-0000-4000-8000-000000000009";
const PHOTO = `citizen_fix_after_photo/${ID}-11111111-1111-4111-8111-111111111111.jpg`;
const CODE = "MEK-AB3K-7Q";
const BIG = "x".repeat(20 * 1024);

let fake: FakeSupabase;
let nextIp = 10;
const freshIp = () => `198.51.100.${nextIp++}`;
const limitKey = (prefix: string, ip: string) => `${prefix}:${hashIp(getClientIp(new Headers({ "x-forwarded-for": ip })))}`;
const noStore = (res: Response) => expect(res.headers.get("cache-control")).toBe("no-store");

beforeEach(() => {
  fake = new FakeSupabase();
  state.fake = fake;
  nextIp = 10;
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fake.seed("authorities", [{ id: AUTH, slug: "kmc", name_en: "KMC", name_ur: "کے ایم سی", short_name: "KMC" }]);
  fake.seed("complaints", [
    { id: ID, authority_id: AUTH, status: "published", verification_round: 0, is_sensitive: false, category: "garbage", description: "d", area_name: "Block 5", town_name: "Gulshan", latitude: 24.9, longitude: 67.1, photo_url: "https://cdn.example/p.jpg", tracking_code_hash: hashTrackingCode(CODE), created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" },
    { id: ID_SENSITIVE, authority_id: AUTH, status: "published", verification_round: 0, is_sensitive: true, category: "sensitive_activity", description: "Secret details", area_name: "Exact street name", town_name: "Karachi", latitude: 24.86, longitude: 67.0, photo_url: "https://cdn.example/secret.jpg", created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z" },
    { id: ID_PENDING, authority_id: AUTH, status: "pending_review", verification_round: 0, is_sensitive: false, category: "garbage", description: "d", area_name: "a", town_name: "t" },
  ]);
  fake.seed("officer_credentials", [{ id: "o1", authority_id: AUTH, label: "KMC", token_hash: hashOfficerToken(OFFICER), is_active: true }]);
  fake.seed("helper_profiles", [{ id: HELPER_ID, slug: "party", name_en: "Party", name_ur: "پارٹی", helper_type: "party", is_verified: true, is_active: true }]);
  fake.seed("helper_credentials", [{ id: "k9", helper_id: HELPER_ID, token_hash: hashHelperToken(HELPER_PARTY), is_active: true }]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const patch = (id: string, body: unknown, headers: Record<string, string> = {}, ip = freshIp()) =>
  PATCH(
    new NextRequest(`http://localhost/api/complaints/${id}`, {
      method: "PATCH",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", "x-forwarded-for": ip, ...headers },
    }),
    { params: Promise.resolve({ id }) }
  );

const getOne = (id: string, cookie?: string) =>
  getComplaint(new NextRequest(`http://localhost/api/complaints/${id}`, { headers: cookie ? { cookie } : {} }), {
    params: Promise.resolve({ id }),
  });

const vote = (body: unknown, ip = freshIp()) =>
  postVote(
    new NextRequest("http://localhost/api/affected", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
    })
  );

const contactReq = (body: unknown, ip = freshIp()) =>
  contact(
    new NextRequest("http://localhost/api/contact", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
    })
  );

const trackReq = (body: unknown, ip = freshIp()) =>
  track(
    new NextRequest("http://localhost/api/track", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
    })
  );

describe("GET /api/complaints/[id]", () => {
  it("is never cached (it carries this visitor's own vote) - also for 404 answers", async () => {
    noStore(await getOne(ID));
    noStore(await getOne(ID_PENDING));
    noStore(await getOne("not-a-uuid"));
  });

  it("withholds the street of a sensitive complaint (and still hides description, photo, pin)", async () => {
    const res = await getOne(ID_SENSITIVE);
    const text = JSON.stringify(await res.json());
    expect(text).toContain("Location withheld");
    for (const secret of ["Exact street name", "Secret details", "secret.jpg", "24.86"]) expect(text).not.toContain(secret);
  });

  it("a normal complaint still shows its area", async () => {
    const json = (await (await getOne(ID)).json()) as { complaint: { areaName: string } };
    expect(json.complaint.areaName).toBe("Block 5");
  });

  it("a pending complaint looks exactly like a missing one", async () => {
    const a = await getOne(ID_PENDING);
    const b = await getOne("dddddddd-0000-4000-8000-0000000000ff");
    expect(a.status).toBe(404);
    expect(await a.json()).toEqual(await b.json());
  });
});

describe("PATCH /api/complaints/[id]", () => {
  it("answers 413 for a huge body, 400 for broken JSON and for a non-object body (all no-store)", async () => {
    const big = await patch(ID, { action: "citizen_mark_fixed", note: BIG });
    expect(big.status).toBe(413);
    noStore(big);
    expect((await patch(ID, "{not json")).status).toBe(400);
    expect((await patch(ID, "[1,2]")).status).toBe(400);
    expect((await patch(ID, "null")).status).toBe(400);
    expect((await patch(ID, { action: "nope" })).status).toBe(400);
  });

  it("a broken rate limiter is 503 (still fail closed), not 429, for citizen and officer calls", async () => {
    fake.failNext("rate_limit_hits", "insert");
    const citizen = await patch(ID, { action: "citizen_mark_fixed", afterPhotoPath: PHOTO });
    expect(citizen.status).toBe(503);
    expect(fake.rows("complaints")[0].status).toBe("published");
    fake.failNext("rate_limit_hits", "insert");
    expect((await patch(ID, { action: "department_update", status: "in_progress" }, { "x-official-token": OFFICER })).status).toBe(503);
  });

  it("officer state machine: no illegal jumps, and a double submit changes the complaint only once", async () => {
    const send = (status: string) => patch(ID, { action: "department_update", status }, { "x-official-token": OFFICER });
    expect((await send("published")).status).toBe(400);
    expect((await send("rejected")).status).toBe(400);
    expect((await send("resolved_department")).status).toBe(200);
    // already resolved: neither a second resolve nor a move back to in_progress is allowed
    expect((await send("resolved_department")).status).toBe(409);
    expect((await send("in_progress")).status).toBe(409);
    expect(fake.rows("complaints").find((c) => c.id === ID)?.verification_round).toBe(1);
    expect(fake.rows("status_updates")).toHaveLength(1);
    // pending complaints can never be moved by an officer
    expect((await patch(ID_PENDING, { action: "department_update", status: "in_progress" }, { "x-official-token": OFFICER })).status).toBe(409);
  });

  it("an officer cannot attach an after-photo to a SENSITIVE complaint (defence in depth)", async () => {
    fake.files.push({ bucket: "complaint-media", path: `department_after_photo/${ID_SENSITIVE}-11111111-1111-4111-8111-111111111111.jpg` });
    const res = await patch(
      ID_SENSITIVE,
      { action: "department_update", status: "resolved_department", afterPhotoPath: `department_after_photo/${ID_SENSITIVE}-11111111-1111-4111-8111-111111111111.jpg` },
      { "x-official-token": OFFICER }
    );
    expect(res.status).toBe(400);
    const row = fake.rows("complaints").find((c) => c.id === ID_SENSITIVE)!;
    expect(row.status).toBe("published");
    expect(row.after_photo_url).toBeUndefined();
    // ...but a plain status change with no photo still works
    expect((await patch(ID_SENSITIVE, { action: "department_update", status: "in_progress" }, { "x-official-token": OFFICER })).status).toBe(200);
  });

  it("a party helper cannot make a fix claim unless HELPER_ALLOW_PARTY=true", async () => {
    fake.files.push({ bucket: "complaint-media", path: PHOTO });
    const res = await patch(ID, { action: "citizen_mark_fixed", afterPhotoPath: PHOTO }, { "x-helper-token": HELPER_PARTY });
    expect(res.status).toBe(401);
    expect(fake.rows("complaints")[0].status).toBe("published");
    expect(fake.rows("helper_claims")).toHaveLength(0);
    vi.stubEnv("HELPER_ALLOW_PARTY", "true");
    const ok = await patch(ID, { action: "citizen_mark_fixed", afterPhotoPath: PHOTO }, { "x-helper-token": HELPER_PARTY });
    expect(ok.status).toBe(200);
    noStore(ok);
  });

  it("a pending complaint cannot be claimed and looks like a missing one", async () => {
    vi.stubEnv("HELPER_ALLOW_PARTY", "true");
    const res = await patch(ID_PENDING, { action: "citizen_mark_fixed", afterPhotoPath: PHOTO }, { "x-helper-token": HELPER_PARTY });
    expect(res.status).toBe(404);
  });
});

describe("/api/affected (votes)", () => {
  it("GET answers (including userVote) are never cached", async () => {
    const res = await getVotes(new NextRequest(`http://localhost/api/affected?complaintId=${ID}`));
    expect(res.status).toBe(200);
    noStore(res);
    noStore(await getVotes(new NextRequest(`http://localhost/api/affected?complaintId=${ID_PENDING}`)));
  });

  it("POST answers, errors and the cookie-setting answer are no-store", async () => {
    const ok = await vote({ complaintId: ID, vote: "affected" });
    expect(ok.status).toBe(200);
    expect(ok.cookies.get("mek_did")?.value).toBeTruthy();
    noStore(ok);
    noStore(await vote({ complaintId: "x", vote: "yes" }));
  });

  it("cannot vote on a pending (non-public) complaint: same 404 as a missing one", async () => {
    const a = await vote({ complaintId: ID_PENDING, vote: "affected" });
    const b = await vote({ complaintId: "dddddddd-0000-4000-8000-0000000000ff", vote: "affected" });
    expect(a.status).toBe(404);
    expect(await a.json()).toEqual(await b.json());
    expect(fake.rows("complaint_votes")).toHaveLength(0);
  });

  it("answers 413 for a huge body and 400 for JSON that is not an object", async () => {
    expect((await vote({ complaintId: ID, vote: "affected", pad: BIG })).status).toBe(413);
    expect((await vote("not json")).status).toBe(400);
    expect((await vote("7")).status).toBe(400);
    expect((await vote("[]")).status).toBe(400);
    expect(fake.rows("complaint_votes")).toHaveLength(0);
  });
});

describe("POST /api/contact", () => {
  const valid = { kind: "general", message: "Hello, this is a question for you." };

  it("strips CR/LF and other control characters from single-line fields (no header injection)", async () => {
    const res = await contactReq({
      ...valid,
      kind: "false_complaint",
      complaintRef: `${ID}\r\nBcc: evil@example.com`,
      replyContact: "me@example.com\r\nBcc: evil@example.com\u2028x\u0000y",
    });
    expect(res.status).toBe(200);
    const row = fake.rows("contact_messages")[0];
    expect(String(row.reply_contact)).not.toMatch(/[\r\n\u2028\u0000]/);
    expect(String(row.complaint_ref)).not.toMatch(/[\r\n]/);
    expect(row.complaint_id).toBe(ID);
  });

  it("keeps line breaks in the message but removes other control characters", async () => {
    await contactReq({ ...valid, message: "line one\r\nline two\u0007 with bell and more text" });
    const message = String(fake.rows("contact_messages")[0].message);
    expect(message).toBe("line one\nline two  with bell and more text");
    expect(message).not.toContain("\r");
    expect(message).not.toContain("\u0007");
  });

  it("never echoes the input back (HTML stays out of every answer) and answers are no-store", async () => {
    const evil = "<script>alert(1)</script> this is a long enough message";
    const ok = await contactReq({ ...valid, message: evil });
    noStore(ok);
    expect(JSON.stringify(await ok.json())).not.toContain("script");
    const bad = await contactReq({ kind: "<img src=x onerror=alert(1)>", message: evil });
    expect(bad.status).toBe(400);
    noStore(bad);
    expect(JSON.stringify(await bad.json())).not.toContain("img");
  });

  it("answers 413 for a huge body, 400 for broken JSON / arrays, and stores nothing", async () => {
    expect((await contactReq({ ...valid, replyContact: BIG })).status).toBe(413);
    expect((await contactReq("{oops")).status).toBe(400);
    expect((await contactReq("[]")).status).toBe(400);
    expect(fake.rows("contact_messages")).toHaveLength(0);
  });

  it("honeypot: looks like success, stores nothing", async () => {
    const res = await contactReq({ ...valid, website: "http://spam.example" });
    expect(res.status).toBe(200);
    expect(fake.rows("contact_messages")).toHaveLength(0);
  });

  it("limits: 5 per day per connection, and fail closed (503) when the limiter is broken", async () => {
    const ip = "198.51.100.150";
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await contactReq(valid, ip)).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    fake.failNext("rate_limit_hits", "insert");
    expect((await contactReq(valid)).status).toBe(503);
  });

  it("a bad request never costs rate-limit allowance", async () => {
    const ip = "198.51.100.151";
    await contactReq({ kind: "nope", message: "x" }, ip);
    expect(fake.rows("rate_limit_hits").filter((r) => String(r.bucket_key) === limitKey("contact", ip))).toHaveLength(0);
  });
});

describe("POST /api/track", () => {
  it("every answer is no-store: found, not found, bad format, too many attempts", async () => {
    const found = await trackReq({ code: CODE });
    expect(found.status).toBe(200);
    noStore(found);
    const missing = await trackReq({ code: "MEK-AAAA-22" });
    expect(missing.status).toBe(404);
    noStore(missing);
    noStore(await trackReq({ code: "nope" }));
    const ip = "198.51.100.160";
    fake.seed("rate_limit_hits", Array.from({ length: 20 }, () => ({ bucket_key: limitKey("track", ip), created_at: new Date().toISOString() })));
    const limited = await trackReq({ code: CODE }, ip);
    expect(limited.status).toBe(429);
    noStore(limited);
  });

  it("a code that is not a string is a 400, not a server error (was a 500)", async () => {
    for (const code of [123, { a: 1 }, ["MEK-AB3K-7Q"], null, true]) {
      const res = await trackReq({ code });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe("INVALID_CODE");
    }
    expect((await trackReq("not json")).status).toBe(400);
    expect((await trackReq("null")).status).toBe(400);
    expect((await trackReq("[]")).status).toBe(400);
  });

  it("answers 413 for a huge body", async () => {
    expect((await trackReq({ code: CODE, pad: BIG })).status).toBe(413);
  });

  it("a wrong code answers the same whether or not a complaint with a similar code exists; no hashes leak", async () => {
    const a = await trackReq({ code: "MEK-AAAA-22" });
    const b = await trackReq({ code: "MEK-ZZZZ-33" });
    expect(await a.json()).toEqual(await b.json());
    const ok = JSON.stringify(await (await trackReq({ code: CODE })).json());
    expect(ok).not.toMatch(/tracking_code_hash|token|ip_hash|voter/);
  });

  it("hides the street, photo and after-photo of a sensitive complaint even from its own code holder", async () => {
    const SC = "MEK-SENS-77";
    fake.rows("complaints").find((c) => c.id === ID_SENSITIVE)!.tracking_code_hash = hashTrackingCode(SC);
    const text = JSON.stringify(await (await trackReq({ code: SC })).json());
    expect(text).toContain("Location withheld");
    expect(text).not.toContain("Exact street name");
    expect(text).not.toContain("secret.jpg");
  });
});
