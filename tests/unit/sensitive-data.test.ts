import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import { hashTrackingCode } from "@/lib/tracking-code";

const state = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: () => state.fake,
  MEDIA_BUCKET: "complaint-media",
  PRIVATE_MEDIA_BUCKET: "complaint-media-private",
}));

import { getComplaintById, getComplaintList, getMapPoints } from "@/app/_lib/data";
import { POST as track } from "@/app/api/track/route";
import { generateMetadata as complaintMetadata } from "../../src/app/[locale]/complaint/[id]/page";

const NORMAL_ID = "44444444-4444-4444-8444-444444444444";
const SENSITIVE_ID = "55555555-5555-4555-8555-555555555555";
const PENDING_ID = "66666666-6666-4666-8666-666666666666";
const authority = { id: "a1", slug: "kmc", name_en: "KMC", name_ur: "کے ایم سی", short_name: "KMC" };

const base = {
  authority,
  status: "published",
  resolved_by: null,
  created_at: "2026-09-20T10:00:00Z",
  updated_at: "2026-09-20T10:00:00Z",
  town_name: "Gulshan",
  affected_count: 0,
};

const normal = {
  ...base,
  id: NORMAL_ID,
  category: "garbage",
  description: "Garbage pile near the park",
  area_name: "Block 5, Gulshan",
  latitude: 24.92,
  longitude: 67.09,
  photo_url: "https://cdn.example/photo.jpg",
  video_url: "https://cdn.example/clip.mp4",
  is_sensitive: false,
};

const sensitive = {
  ...base,
  id: SENSITIVE_ID,
  category: "sensitive_activity",
  description: "Secret details that must stay private",
  area_name: "Exact street name",
  latitude: 24.8607,
  longitude: 67.0011,
  photo_url: "https://cdn.example/secret.jpg",
  video_url: "https://cdn.example/secret.mp4",
  is_sensitive: true,
};

const pending = { ...normal, id: PENDING_ID, status: "pending_review" };

let fake: FakeSupabase;

beforeEach(() => {
  fake = new FakeSupabase().seed("complaints", [normal, sensitive, pending]);
  state.fake = fake;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(Math, "random").mockReturnValue(0.5);
});

describe("getComplaintById (public complaint page)", () => {
  it("keeps everything for a normal complaint", async () => {
    const c = await getComplaintById(NORMAL_ID);
    expect(c).toMatchObject({
      areaName: "Block 5, Gulshan",
      latitude: 24.92,
      longitude: 67.09,
      photoUrl: "https://cdn.example/photo.jpg",
      videoUrl: "https://cdn.example/clip.mp4",
    });
  });

  it("blanks photo, video, exact location and street for a sensitive complaint", async () => {
    const c = await getComplaintById(SENSITIVE_ID);
    expect(c).not.toBeNull();
    expect(c).toMatchObject({ latitude: 0, longitude: 0, photoUrl: "", videoUrl: null, areaName: "Location withheld" });
    const json = JSON.stringify(c);
    expect(json).not.toContain("secret.jpg");
    expect(json).not.toContain("secret.mp4");
    expect(json).not.toContain("Exact street name");
    expect(json).not.toContain("24.8607");
  });

  it("also blanks the description and the after-photo of a sensitive complaint (defence in depth)", async () => {
    fake.seed("complaints", [
      { ...sensitive, id: "88888888-8888-4888-8888-888888888888", after_photo_url: "https://cdn.example/after-secret.jpg" },
    ]);
    const c = await getComplaintById("88888888-8888-4888-8888-888888888888");
    expect(c).not.toBeNull();
    const json = JSON.stringify(c);
    expect(json).not.toContain("Secret details that must stay private");
    expect(json).not.toContain("after-secret.jpg");
  });

  it("counts only the votes of the current verification round", async () => {
    const id = "99999999-9999-4999-8999-999999999999";
    fake.seed("complaints", [{ ...normal, id, verification_round: 1 }]);
    fake.seed("complaint_votes", [
      { complaint_id: id, vote_group: "confirmation", vote: "no", round: 0, voter_hash: "a" },
      { complaint_id: id, vote_group: "confirmation", vote: "no", round: 0, voter_hash: "b" },
      { complaint_id: id, vote_group: "confirmation", vote: "yes", round: 1, voter_hash: "c" },
    ]);
    const c = await getComplaintById(id);
    expect(c?.votes).toMatchObject({ yes: 1, no: 0 });
  });

  it("returns the visitor's own vote of the current round only (userVote)", async () => {
    const id = "99999999-9999-4999-8999-999999999998";
    fake.seed("complaints", [{ ...normal, id, verification_round: 1 }]);
    fake.seed("complaint_votes", [
      { complaint_id: id, vote_group: "confirmation", vote: "no", round: 0, voter_hash: "me" },
      { complaint_id: id, vote_group: "confirmation", vote: "yes", round: 1, voter_hash: "me" },
      { complaint_id: id, vote_group: "confirmation", vote: "no", round: 1, voter_hash: "other" },
    ]);
    expect((await getComplaintById(id, "me"))?.votes).toMatchObject({ yes: 1, no: 1, userVote: "yes" });
    expect((await getComplaintById(id, "someone-new"))?.votes.userVote).toBeNull();
    expect((await getComplaintById(id))?.votes.userVote).toBeNull();
  });

  it("treats unapproved (pending_review) and unknown complaints as 'not found'", async () => {
    expect(await getComplaintById(PENDING_ID)).toBeNull();
    expect(await getComplaintById("77777777-7777-4777-8777-777777777777")).toBeNull();
  });

  it("does not even query the database for an id that is not a UUID", async () => {
    const spy = vi.spyOn(fake, "from");
    expect(await getComplaintById("1; drop table complaints")).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("complaint page metadata (sensitive / hidden complaints)", () => {
  const meta = (id: string, locale = "en") => complaintMetadata({ params: Promise.resolve({ locale, id }) });

  it("never puts the area or description of a sensitive complaint in any meta tag and marks it noindex", async () => {
    const md = await meta(SENSITIVE_ID);
    const json = JSON.stringify(md);
    expect(md.robots).toEqual({ index: false, follow: false });
    expect(json).not.toContain("Exact street name");
    expect(json).not.toContain("Secret details");
    expect(json).not.toContain("Location withheld");
  });

  it("treats a pending complaint like 'not found' (noindex, generic title)", async () => {
    const md = await meta(PENDING_ID);
    expect(md.title).toBe("Complaint not found");
    expect(md.robots).toEqual({ index: false, follow: false });
    expect(JSON.stringify(md)).not.toContain("Gulshan");
  });
});

describe("getComplaintList (feed)", () => {
  it("never shows a photo for sensitive complaints and never lists pending ones", async () => {
    const list = await getComplaintList();
    expect(list.map((c) => c.id).sort()).toEqual([NORMAL_ID, SENSITIVE_ID].sort());
    expect(list.find((c) => c.id === SENSITIVE_ID)?.photoUrl).toBe("");
    expect(list.find((c) => c.id === NORMAL_ID)?.photoUrl).toBe("https://cdn.example/photo.jpg");
  });

  it("ignores a status filter that is not public", async () => {
    const list = await getComplaintList({ status: "pending_review" });
    expect(list.map((c) => c.id)).not.toContain(PENDING_ID);
  });

  it("returns an empty list instead of crashing when the database fails", async () => {
    fake.failNext("complaints", "select");
    expect(await getComplaintList()).toEqual([]);
  });
});

describe("getMapPoints (public map)", () => {
  it("leaves sensitive and unapproved complaints off the map completely", async () => {
    const points = await getMapPoints();
    expect(points.map((p) => p.id)).toEqual([NORMAL_ID]);
    expect(JSON.stringify(points)).not.toContain("24.8607");
  });
});

describe("POST /api/track (reporter looks up their own complaint)", () => {
  const CODE_NORMAL = "MEK-ABCD-23";
  const CODE_SENSITIVE = "MEK-WXYZ-45";

  beforeEach(() => {
    fake.tables["complaints"] = [
      { ...normal, tracking_code_hash: hashTrackingCode(CODE_NORMAL) },
      { ...sensitive, tracking_code_hash: hashTrackingCode(CODE_SENSITIVE) },
    ];
  });

  const call = async (body: unknown, ip = "203.0.113.50") => {
    const response = await track(
      new NextRequest("http://localhost/api/track", {
        method: "POST",
        body: typeof body === "string" ? body : JSON.stringify(body),
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
      })
    );
    return { status: response.status, json: (await response.json()) as { complaint?: Record<string, unknown>; error?: string } };
  };

  it("finds a normal complaint by its code (any letter case)", async () => {
    const { status, json } = await call({ code: "mek-abcd-23" });
    expect(status).toBe(200);
    expect(json.complaint).toMatchObject({ id: NORMAL_ID, areaName: "Block 5, Gulshan", photoUrl: "https://cdn.example/photo.jpg" });
  });

  it("hides area and photo of a sensitive complaint, even from its own reporter", async () => {
    const { status, json } = await call({ code: CODE_SENSITIVE });
    expect(status).toBe(200);
    expect(json.complaint).toMatchObject({ areaName: "Location withheld", photoUrl: null });
    const text = JSON.stringify(json);
    expect(text).not.toContain("Exact street name");
    expect(text).not.toContain("secret.jpg");
    expect(text).not.toContain("Secret details");
  });

  it("does not return the after-photo of a sensitive complaint, but does for a normal one", async () => {
    fake.tables["complaints"] = [
      { ...normal, after_photo_url: "https://cdn.example/after-normal.jpg", tracking_code_hash: hashTrackingCode(CODE_NORMAL) },
      { ...sensitive, after_photo_url: "https://cdn.example/after-secret.jpg", tracking_code_hash: hashTrackingCode(CODE_SENSITIVE) },
    ];
    const normalResult = await call({ code: CODE_NORMAL });
    expect(normalResult.json.complaint).toMatchObject({ afterPhotoUrl: "https://cdn.example/after-normal.jpg" });
    const sensitiveResult = await call({ code: CODE_SENSITIVE });
    expect(sensitiveResult.json.complaint).toMatchObject({ afterPhotoUrl: null });
    expect(JSON.stringify(sensitiveResult.json)).not.toContain("after-secret.jpg");
  });

  it("never returns the hash or the internal columns", async () => {
    const text = JSON.stringify((await call({ code: CODE_NORMAL })).json);
    expect(text).not.toContain(hashTrackingCode(CODE_NORMAL));
    expect(text).not.toContain("tracking_code_hash");
    expect(text).not.toContain("is_sensitive");
  });

  it("answers 400 for a badly shaped code and 404 for a code nobody has", async () => {
    expect((await call({ code: "hello" })).status).toBe(400);
    expect((await call("not json")).status).toBe(400);
    expect((await call({ code: "MEK-ZZZZ-99" })).status).toBe(404);
  });

  it("slows down guessing: the 21st try from one IP in an hour gets 429", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) statuses.push((await call({ code: "MEK-ZZZZ-99" }, "198.51.100.9")).status);
    expect(statuses.slice(0, 20).every((s) => s === 404)).toBe(true);
    expect(statuses[20]).toBe(429);
  });
});
