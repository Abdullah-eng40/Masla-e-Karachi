import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeSupabase } from "../helpers/fake-supabase";
import {
  AFFECTABLE_STATUSES,
  CONFIRMATION_STATUSES,
  buildVoteBurstMessage,
  detectVoteBurst,
  getVoteState,
  NEW_DEVICES_PER_IP_PER_DAY,
  VOTABLE_PUBLIC_STATUSES,
} from "@/lib/voting";

const COMPLAINT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const vote = (over: Record<string, unknown>) => ({
  complaint_id: COMPLAINT,
  voter_hash: "v1",
  vote_group: "confirmation",
  vote: "yes",
  round: 0,
  ...over,
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("getVoteState - vote rounds", () => {
  it("counts only the CURRENT round for yes/no", async () => {
    const fake = new FakeSupabase().seed("complaint_votes", [
      vote({ voter_hash: "a", vote: "yes", round: 0 }),
      vote({ voter_hash: "b", vote: "no", round: 0 }),
      vote({ voter_hash: "c", vote: "no", round: 0 }),
      vote({ voter_hash: "d", vote: "yes", round: 1 }),
    ]);
    const round0 = await getVoteState(fake.asClient(), COMPLAINT, 0, null);
    const round1 = await getVoteState(fake.asClient(), COMPLAINT, 1, null);
    expect([round0.yes, round0.no]).toEqual([1, 2]);
    expect([round1.yes, round1.no]).toEqual([1, 0]);
  });

  it("counts 'affected' votes once, whatever the round", async () => {
    const fake = new FakeSupabase().seed("complaint_votes", [
      vote({ voter_hash: "a", vote_group: "affected", vote: "affected", round: 0 }),
      vote({ voter_hash: "b", vote_group: "affected", vote: "affected", round: 0 }),
    ]);
    expect((await getVoteState(fake.asClient(), COMPLAINT, 3, null)).affectedCount).toBe(2);
  });

  it("does not mix in votes of other complaints", async () => {
    const fake = new FakeSupabase().seed("complaint_votes", [vote({ complaint_id: OTHER, voter_hash: "a" })]);
    const state = await getVoteState(fake.asClient(), COMPLAINT, 0, null);
    expect([state.yes, state.no, state.affectedCount]).toEqual([0, 0, 0]);
  });

  it("reports this visitor's own vote of the current round only", async () => {
    const fake = new FakeSupabase().seed("complaint_votes", [
      vote({ voter_hash: "me", vote: "yes", round: 0 }),
      vote({ voter_hash: "me", vote: "no", round: 1 }),
      vote({ voter_hash: "me", vote_group: "affected", vote: "affected", round: 0 }),
    ]);
    const inRound0 = await getVoteState(fake.asClient(), COMPLAINT, 0, "me");
    const inRound1 = await getVoteState(fake.asClient(), COMPLAINT, 1, "me");
    const inRound2 = await getVoteState(fake.asClient(), COMPLAINT, 2, "me");
    expect(inRound0).toMatchObject({ userVote: "yes", userAffected: true });
    expect(inRound1).toMatchObject({ userVote: "no", userAffected: true });
    expect(inRound2).toMatchObject({ userVote: null, userAffected: true }); // fresh round: may vote again
  });

  it("knows nothing about an unknown visitor", async () => {
    const fake = new FakeSupabase().seed("complaint_votes", [vote({ voter_hash: "me" })]);
    expect(await getVoteState(fake.asClient(), COMPLAINT, 0, null)).toMatchObject({ userVote: null, userAffected: false });
  });

  it("throws when the database fails, so the route can answer 500", async () => {
    const fake = new FakeSupabase().failNext("complaint_votes", "select", "db down");
    await expect(getVoteState(fake.asClient(), COMPLAINT, 0, null)).rejects.toMatchObject({ message: "db down" });
  });
});

describe("voting rules", () => {
  it("defaults to 5 yes / 5 no", async () => {
    const mod = await import("@/lib/voting");
    expect([mod.CONFIRM_YES_THRESHOLD, mod.CONFIRM_NO_THRESHOLD]).toEqual([5, 5]);
  });

  it("reads VOTE_*_THRESHOLD from the environment", async () => {
    vi.stubEnv("VOTE_YES_THRESHOLD", "7");
    vi.stubEnv("VOTE_NO_THRESHOLD", "9");
    const mod = await import("@/lib/voting");
    expect([mod.CONFIRM_YES_THRESHOLD, mod.CONFIRM_NO_THRESHOLD]).toEqual([7, 9]);
  });

  it.each(["2", "0", "-4", "abc", ""])("ignores the unsafe threshold %j (minimum is 3)", async (value) => {
    vi.stubEnv("VOTE_YES_THRESHOLD", value);
    const mod = await import("@/lib/voting");
    expect(mod.CONFIRM_YES_THRESHOLD).toBe(5);
  });

  it("one IP can never reach a threshold alone", async () => {
    const mod = await import("@/lib/voting");
    expect(NEW_DEVICES_PER_IP_PER_DAY).toBeLessThan(Math.min(mod.CONFIRM_YES_THRESHOLD, mod.CONFIRM_NO_THRESHOLD));
  });

  it("only public statuses can be voted on, and never pending_review or rejected", () => {
    for (const status of [...AFFECTABLE_STATUSES, ...CONFIRMATION_STATUSES]) {
      expect(VOTABLE_PUBLIC_STATUSES).toContain(status);
    }
    expect(VOTABLE_PUBLIC_STATUSES).not.toContain("pending_review");
    expect(VOTABLE_PUBLIC_STATUSES).not.toContain("rejected");
  });
});

describe("detectVoteBurst", () => {
  const T0 = Date.parse("2026-01-01T10:00:00Z");
  const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();

  it("8 yes votes inside 30 minutes is a burst; 7 is not", () => {
    const eight = Array.from({ length: 8 }, (_, i) => at(i * 3));
    expect(detectVoteBurst({ yesTimes: eight })).toEqual({ burst: true, count: 8, windowMinutes: 30 });
    expect(detectVoteBurst({ yesTimes: eight.slice(0, 7) }).burst).toBe(false);
  });

  it("slow votes (one every 10 minutes) never form a burst", () => {
    const slow = Array.from({ length: 20 }, (_, i) => at(i * 10));
    const result = detectVoteBurst({ yesTimes: slow });
    expect(result.burst).toBe(false);
    expect(result.count).toBe(4); // 0, 10, 20, 30 minutes
  });

  it("finds a burst hidden among slow votes, whatever the input order", () => {
    const times = [at(500), ...Array.from({ length: 8 }, (_, i) => at(100 + i)), at(0)];
    expect(detectVoteBurst({ yesTimes: times.reverse() }).burst).toBe(true);
  });

  it("accepts Date and number inputs, ignores unreadable ones, handles an empty list", () => {
    expect(detectVoteBurst({ yesTimes: [] })).toEqual({ burst: false, count: 0, windowMinutes: 30 });
    const mixed = [new Date(T0), T0 + 1000, "not a date", ...Array.from({ length: 6 }, (_, i) => at(i + 1))];
    expect(detectVoteBurst({ yesTimes: mixed }).count).toBe(8);
  });

  it("windowMinutes and minVotes can be changed", () => {
    const times = [at(0), at(1), at(2)];
    expect(detectVoteBurst({ yesTimes: times, minVotes: 3, windowMinutes: 5 }).burst).toBe(true);
    expect(detectVoteBurst({ yesTimes: [at(0), at(10), at(20)], minVotes: 3, windowMinutes: 5 }).burst).toBe(false);
  });

  it("maxDistinctIpBuckets: votes from many different networks are not a burst", () => {
    const times = Array.from({ length: 8 }, (_, i) => at(i));
    expect(detectVoteBurst({ yesTimes: times, ipBuckets: times.map((_, i) => `n${i}`), maxDistinctIpBuckets: 2 }).burst).toBe(false);
    expect(detectVoteBurst({ yesTimes: times, ipBuckets: times.map((_, i) => `n${i % 2}`), maxDistinctIpBuckets: 2 }).burst).toBe(true);
  });

  it("the moderator message holds the complaint id and counts only", () => {
    const text = buildVoteBurstMessage(COMPLAINT, 9, 30, 9, 1);
    expect(text).toContain(COMPLAINT);
    expect(text).toContain("9 yes votes within 30 minutes");
    expect(text).not.toMatch(/voter|hash|device|\bip\b/i);
  });
});
