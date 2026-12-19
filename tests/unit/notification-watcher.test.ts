import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Capture the effect instead of rendering (the test environment is node, there is no DOM).
let effect: (() => void | (() => void)) | undefined;
vi.mock("react", () => ({
  useEffect: (fn: () => void | (() => void)) => {
    effect = fn;
  },
}));

const checkMock = vi.fn(async () => "ok");
vi.mock("@/components/notifications/notifications", () => ({
  checkForStatusChanges: (...args: unknown[]) => checkMock(...(args as [])),
}));

vi.mock("@/components/notifications/NewAlertToast", () => ({ default: function NewAlertToast() { return null; } }));

import NewAlertToast from "@/components/notifications/NewAlertToast";
import NotificationWatcher from "@/components/notifications/NotificationWatcher";

type Handler = () => void;

describe("NotificationWatcher", () => {
  const added: { target: string; type: string; fn: Handler }[] = [];
  const removed: { target: string; type: string; fn: Handler }[] = [];
  let visibility: "visible" | "hidden";
  let intervals: { id: number; ms: number; fn: Handler }[];
  let cleared: number[];

  beforeEach(() => {
    added.length = 0;
    removed.length = 0;
    intervals = [];
    cleared = [];
    visibility = "visible";
    checkMock.mockClear();
    effect = undefined;
    const doc = {
      get visibilityState() {
        return visibility;
      },
      addEventListener: (type: string, fn: Handler) => added.push({ target: "document", type, fn }),
      removeEventListener: (type: string, fn: Handler) => removed.push({ target: "document", type, fn }),
    };
    const win = {
      addEventListener: (type: string, fn: Handler) => added.push({ target: "window", type, fn }),
      removeEventListener: (type: string, fn: Handler) => removed.push({ target: "window", type, fn }),
      setInterval: (fn: Handler, ms: number) => {
        const id = intervals.length + 1;
        intervals.push({ id, ms, fn });
        return id;
      },
      clearInterval: (id: number) => void cleared.push(id),
    };
    (globalThis as unknown as { document: unknown }).document = doc;
    (globalThis as unknown as { window: unknown }).window = win;
  });
  afterEach(() => {
    delete (globalThis as unknown as { document?: unknown }).document;
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  function mount() {
    // The watcher renders only the small new-alert toast (which stays invisible until an alert arrives).
    const element = NotificationWatcher() as { type: unknown } | null;
    expect(element?.type).toBe(NewAlertToast);
    expect(effect).toBeTypeOf("function");
    return effect!() as () => void;
  }

  it("checks once on load, then on visibility, focus and online, and every 3 minutes", () => {
    mount();
    expect(checkMock).toHaveBeenCalledTimes(1);
    expect(added.map((a) => `${a.target}:${a.type}`).sort()).toEqual(["document:visibilitychange", "window:focus", "window:online"]);
    expect(intervals).toHaveLength(1);
    expect(intervals[0].ms).toBe(3 * 60 * 1000);

    for (const a of added) a.fn();
    expect(checkMock).toHaveBeenCalledTimes(1 + 3);
    intervals[0].fn();
    expect(checkMock).toHaveBeenCalledTimes(1 + 3 + 1);
  });

  it("does not check from an event or the timer while the tab is hidden", () => {
    mount();
    checkMock.mockClear();
    visibility = "hidden";
    for (const a of added) a.fn();
    intervals[0].fn();
    expect(checkMock).not.toHaveBeenCalled();
  });

  it("clean-up removes every listener and the interval it added", () => {
    const cleanup = mount();
    cleanup();
    expect(removed.map((r) => `${r.target}:${r.type}`).sort()).toEqual(added.map((a) => `${a.target}:${a.type}`).sort());
    for (const a of added) expect(removed.some((r) => r.target === a.target && r.type === a.type && r.fn === a.fn)).toBe(true);
    expect(cleared).toEqual(intervals.map((i) => i.id));
  });
});
