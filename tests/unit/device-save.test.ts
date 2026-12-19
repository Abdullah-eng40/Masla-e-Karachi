import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Minimal in-memory window + localStorage for the node test environment.
function installFakeWindow() {
  const data = new Map<string, string>();
  const events: string[] = [];
  const localStorage = {
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  const fakeWindow = {
    localStorage,
    dispatchEvent: (e: Event) => {
      events.push(e.type);
      return true;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  (globalThis as unknown as { window: unknown }).window = fakeWindow;
  (globalThis as unknown as { Event: unknown }).Event ??= class {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  };
  return { data, events };
}

describe("do not save on this device", () => {
  let env: ReturnType<typeof installFakeWindow>;
  beforeEach(() => {
    env = installFakeWindow();
  });
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  it("saves tracking codes and votes by default", async () => {
    const codes = await import("@/components/report/savedCodes");
    const votes = await import("@/components/complaint/own-votes");
    expect(codes.isDeviceSaveEnabled()).toBe(true);
    expect(codes.saveTrackingCode("MEK-AB3K-7Q")).toBe(true);
    expect(votes.saveOwnVote("c1", { affected: true })).toBe(true);
    expect(env.data.get(codes.SAVED_CODES_KEY)).toContain("MEK-AB3K-7Q");
    expect(env.data.get(votes.OWN_VOTES_KEY)).toContain("c1");
  });

  it("stores nothing when the option is on", async () => {
    const codes = await import("@/components/report/savedCodes");
    const votes = await import("@/components/complaint/own-votes");
    const notes = await import("@/components/notifications/notifications");
    env.data.set(codes.DEVICE_SAVE_KEY, "off");
    expect(codes.isDeviceSaveEnabled()).toBe(false);
    expect(codes.saveTrackingCode("MEK-AB3K-7Q")).toBe(false);
    expect(votes.saveOwnVote("c1", { affected: true })).toBe(false);
    expect(await notes.checkForStatusChanges(true)).toBe("skipped");
    expect(env.data.has(codes.SAVED_CODES_KEY)).toBe(false);
    expect(env.data.has(votes.OWN_VOTES_KEY)).toBe(false);
    expect(env.data.has(notes.LAST_CHECK_KEY)).toBe(false);
  });

  it("clear functions still work while the option is on", async () => {
    const codes = await import("@/components/report/savedCodes");
    const votes = await import("@/components/complaint/own-votes");
    expect(codes.saveTrackingCode("MEK-AB3K-7Q")).toBe(true);
    expect(votes.saveOwnVote("c1", { affected: true })).toBe(true);
    env.data.set(codes.DEVICE_SAVE_KEY, "off");
    expect(codes.clearSavedCodes()).toBe(true);
    expect(votes.clearOwnVotes()).toBe(true);
    expect(env.data.has(codes.SAVED_CODES_KEY)).toBe(false);
    expect(env.data.has(votes.OWN_VOTES_KEY)).toBe(false);
  });
});
