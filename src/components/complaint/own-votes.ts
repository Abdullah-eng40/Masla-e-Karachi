"use client";

import { useMemo, useSyncExternalStore } from "react";
import { isDeviceSaveEnabled } from "@/components/report/savedCodes";

// The server does not (yet) tell us what THIS visitor already voted, and there are
// no accounts. So each vote is also remembered in this browser's localStorage.
// If the API sends its own value (userVote / userAffected) that one wins.
export const OWN_VOTES_KEY = "mek_own_votes";
const CHANGE_EVENT = "mek-own-votes-changed";
const MAX_ENTRIES = 200; // keep the stored list small

export interface OwnVotes {
  affected?: boolean;
  confirm?: "yes" | "no";
}

type Store = Record<string, OwnVotes>;

function readRaw(): string {
  try {
    return window.localStorage.getItem(OWN_VOTES_KEY) ?? "{}";
  } catch {
    return "{}"; // storage blocked (private mode)
  }
}

function parseStore(raw: string): Store {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Store = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const v = value as Record<string, unknown>;
      const entry: OwnVotes = {};
      if (v.affected === true) entry.affected = true;
      if (v.confirm === "yes" || v.confirm === "no") entry.confirm = v.confirm;
      out[id] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

// null on the server and during hydration, so server and first client render match.
const getServerSnapshot = (): string | null => null;

/** This visitor's remembered votes for one complaint (empty object until the browser is ready). */
export function useOwnVotes(complaintId: string): OwnVotes {
  const raw = useSyncExternalStore<string | null>(subscribe, readRaw, getServerSnapshot);
  return useMemo(() => (raw === null ? {} : (parseStore(raw)[complaintId] ?? {})), [raw, complaintId]);
}

/** Removes every remembered vote from this browser. */
export function clearOwnVotes(): boolean {
  try {
    window.localStorage.removeItem(OWN_VOTES_KEY);
    window.dispatchEvent(new Event(CHANGE_EVENT));
    return true;
  } catch {
    return false;
  }
}

/** Saves (or, with `confirm: null`, clears) part of the visitor's vote state. Returns false if storage is blocked or saving is switched off. */
export function saveOwnVote(complaintId: string, patch: { affected?: true; confirm?: "yes" | "no" | null }): boolean {
  if (!isDeviceSaveEnabled()) return false;
  try {
    const store = parseStore(readRaw());
    const entry: OwnVotes = { ...(store[complaintId] ?? {}) };
    if (patch.affected) entry.affected = true;
    if (patch.confirm === null) delete entry.confirm;
    else if (patch.confirm) entry.confirm = patch.confirm;

    delete store[complaintId]; // re-insert at the end = most recent
    if (entry.affected || entry.confirm) store[complaintId] = entry;

    const ids = Object.keys(store);
    for (const id of ids.slice(0, Math.max(0, ids.length - MAX_ENTRIES))) delete store[id];

    window.localStorage.setItem(OWN_VOTES_KEY, JSON.stringify(store));
    window.dispatchEvent(new Event(CHANGE_EVENT));
    return true;
  } catch {
    return false;
  }
}
