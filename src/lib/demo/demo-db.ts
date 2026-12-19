import type { SupabaseClient } from "@supabase/supabase-js";
// Shared with scripts/generate-demo-seed.mjs: ONE source for the fake rows (JS file, allowJs is on).
import { AUTH, HELPERS, buildDemoRows } from "../../../scripts/demo-rows.mjs";

/**
 * A tiny, READ-ONLY stand-in for the Supabase client that serves the fake showcase data from memory.
 * It understands exactly the query shapes the pages use (select / in / eq / neq / gte / not / or / order / range /
 * limit / count / maybeSingle, the `authority:authorities(...)` join and the two ranking functions).
 * Every write answers with an error, so nothing in demo mode can change anything.
 */

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string; code?: string } | null; count?: number | null };

const DAY = 86_400_000;
const uuid = (kind: number, i: number) => `de0c0000-0000-4000-80${kind.toString(16).padStart(2, "0")}-${i.toString(16).padStart(12, "0")}`;

const AUTHORITIES = [
  { slug: "kwsc", name_en: "Karachi Water and Sewerage Corporation", name_ur: "کراچی واٹر اینڈ سیوریج کارپوریشن", short_name: "KWSC", categories: ["gutter_sewerage", "water_supply"] },
  { slug: "kmc", name_en: "Karachi Metropolitan Corporation", name_ur: "کراچی میٹروپولیٹن کارپوریشن", short_name: "KMC", categories: ["road_pothole"] },
  { slug: "sswmb", name_en: "Sindh Solid Waste Management Board", name_ur: "سندھ سالڈ ویسٹ مینجمنٹ بورڈ", short_name: "SSWMB", categories: ["garbage"] },
  { slug: "k-electric", name_en: "K-Electric", name_ur: "کے الیکٹرک", short_name: "KE", categories: ["electricity", "street_light"] },
  { slug: "ssgc", name_en: "Sui Southern Gas Company", name_ur: "سوئی سدرن گیس کمپنی", short_name: "SSGC", categories: ["gas"] },
  { slug: "police", name_en: "Karachi Police", name_ur: "کراچی پولیس", short_name: "Police", categories: ["sensitive_activity"] },
].map((a, i) => ({ id: uuid(1, i + 1), ...a }));

interface Tables {
  authorities: Row[];
  complaints: Row[];
  helper_profiles: Row[];
  helper_claims: Row[];
  complaint_votes: Row[];
  status_updates: Row[];
}

function build(now: number): Tables {
  const iso = (daysAgo: number, extraMs = 0) => new Date(now - daysAgo * DAY + extraMs).toISOString();
  const authId = new Map(AUTHORITIES.map((a) => [a.slug, a.id]));

  const helper_profiles: Row[] = (HELPERS as { slug: string; en: string; ur: string; type: string }[]).map((h, i) => ({
    id: uuid(2, i + 1), slug: h.slug, name_en: h.en, name_ur: h.ur, helper_type: h.type, is_verified: true, is_active: true, created_at: iso(60),
  }));
  const helperId = new Map(helper_profiles.map((h) => [h.slug as string, h.id as string]));

  const complaints: Row[] = [];
  const status_updates: Row[] = [];
  const complaint_votes: Row[] = [];
  const helper_claims: Row[] = [];

  (buildDemoRows() as ReturnType<typeof buildDemoRows>).forEach((r: Record<string, unknown>, i: number) => {
    const id = uuid(3, i + 1);
    const created = r.created as number;
    const resolvedDays = r.resolvedDays as number | null;
    const status = r.status as string;
    const resolved = status === "resolved_department" || status === "resolved_community";
    const createdAt = iso(created);
    const updatedAt = iso(Math.min(created, resolvedDays ?? created));
    complaints.push({
      id,
      category: r.cat,
      description: r.desc,
      area_name: r.area,
      town_name: r.town,
      latitude: Number(r.lat),
      longitude: Number(r.lng),
      authority_id: authId.get(AUTH[r.cat as keyof typeof AUTH] as string) ?? null,
      photo_url: r.photo ?? null,
      video_url: null,
      after_photo_url: r.after ?? null,
      status,
      resolved_by: r.by ?? null,
      is_sensitive: r.sensitive,
      is_duplicate_of: null,
      is_overdue: r.overdue,
      overdue_at: r.overdue ? iso(1) : null,
      resolved_at: resolved && resolvedDays !== null ? iso(resolvedDays) : null,
      published_at: createdAt,
      affected_count: r.affected,
      verification_round: 0,
      solved_by_helper_id: r.helper ? (helperId.get(r.helper as string) ?? null) : null,
      tracking_code_hash: `demo-${i + 1}`,
      created_at: createdAt,
      updated_at: updatedAt,
    });

    status_updates.push({ id: uuid(4, status_updates.length + 1), complaint_id: id, status: "pending_review", note: "Report submitted, awaiting moderator review.", created_at: createdAt });
    if (status !== "pending_review") {
      status_updates.push({ id: uuid(4, status_updates.length + 1), complaint_id: id, status: "published", note: "Approved by a moderator and made public.", created_at: iso(created, 3_600_000) });
    }
    if (["in_progress", "resolved_department", "resolved_community", "reopened"].includes(status)) {
      status_updates.push({ id: uuid(4, status_updates.length + 1), complaint_id: id, status: "in_progress", note: "The authority has started work.", created_at: iso(created, 2 * DAY) });
    }
    if (!["pending_review", "published", "in_progress"].includes(status)) {
      status_updates.push({ id: uuid(4, status_updates.length + 1), complaint_id: id, status, note: "Demo status update.", created_at: updatedAt });
    }
    if (status === "citizen_fix_pending_verification") {
      for (let n = 1; n <= 4; n++) {
        complaint_votes.push({ id: uuid(5, complaint_votes.length + 1), complaint_id: id, voter_hash: `demo-voter-${n}`, vote_group: "confirmation", vote: n <= 3 ? "yes" : "no", round: 0 });
      }
    }
    if (r.helper) {
      helper_claims.push({ id: uuid(6, helper_claims.length + 1), complaint_id: id, helper_id: helperId.get(r.helper as string), status: "completed", claimed_at: iso(created, 3 * DAY), expires_at: iso(created, 17 * DAY), closed_at: iso(resolvedDays ?? 0) });
    }
    // The featured garbage report has a helper working on it right now (shows the "working on it" banner).
    if (r.key === "f3") {
      helper_claims.push({ id: uuid(6, helper_claims.length + 1), complaint_id: id, helper_id: helperId.get("green-karachi-trust"), status: "active", claimed_at: iso(1), expires_at: new Date(now + 13 * DAY).toISOString(), closed_at: null });
    }
  });

  return { authorities: AUTHORITIES as unknown as Row[], complaints, helper_profiles, helper_claims, complaint_votes, status_updates };
}

// ---------------------------------------------------------------------------------------------------- query engine

const READ_ONLY = { message: "Demo mode is read-only (sample data only).", code: "DEMO_READONLY" };

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1; // nulls last (Postgres default for ascending)
  if (b === null || b === undefined) return -1;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return a < b ? -1 : 1;
}

function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  for (const ch of input) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === "(") depth++;
    if (!quoted && ch === ")") depth--;
    if (!quoted && depth === 0 && ch === ",") {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  if (current) parts.push(current);
  return parts;
}

/** One `column.op.value` piece of a PostgREST or() filter. */
function parseOrPart(part: string): (row: Row) => boolean {
  const first = part.indexOf(".");
  const column = part.slice(0, first);
  const rest = part.slice(first + 1);
  if (rest.startsWith("not.is.null")) return (row) => row[column] !== null && row[column] !== undefined;
  const second = rest.indexOf(".");
  const op = rest.slice(0, second);
  let value = rest.slice(second + 1);
  if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
  if (op === "eq") return (row) => String(row[column]) === value;
  if (op === "ilike") {
    const needle = value.replace(/%/g, "").toLowerCase();
    return (row) => String(row[column] ?? "").toLowerCase().includes(needle);
  }
  return () => true;
}

class DemoQuery implements PromiseLike<Result> {
  private filters: ((row: Row) => boolean)[] = [];
  private orders: { column: string; ascending: boolean }[] = [];
  private limitCount: number | null = null;
  private rangeFrom = 0;
  private rangeTo: number | null = null;
  private wantCount = false;
  private head = false;
  private one: "single" | "maybe" | null = null;
  private withAuthority = false;
  private write = false;

  constructor(
    private readonly table: string,
    private readonly db: Tables
  ) {}

  select(columns?: string, opts?: { count?: string; head?: boolean }) {
    this.withAuthority = typeof columns === "string" && columns.includes("authority:authorities");
    this.wantCount = opts?.count === "exact";
    this.head = Boolean(opts?.head);
    return this;
  }
  insert() { this.write = true; return this; }
  update() { this.write = true; return this; }
  upsert() { this.write = true; return this; }
  delete() { this.write = true; return this; }
  in(column: string, values: unknown[]) { this.filters.push((r) => values.includes(r[column])); return this; }
  eq(column: string, value: unknown) { this.filters.push((r) => r[column] === value); return this; }
  neq(column: string, value: unknown) { this.filters.push((r) => r[column] !== value); return this; }
  gte(column: string, value: unknown) { this.filters.push((r) => compare(r[column], value) >= 0 && r[column] != null); return this; }
  is(column: string, value: unknown) { this.filters.push((r) => (value === null ? r[column] == null : r[column] === value)); return this; }
  not(column: string, op: string, value: unknown) {
    if (op === "is") this.filters.push((r) => (value === null ? r[column] != null : r[column] !== value));
    return this;
  }
  or(expression: string) {
    const tests = splitTopLevel(expression).map(parseOrPart);
    this.filters.push((r) => tests.some((t) => t(r)));
    return this;
  }
  order(column: string, opts?: { ascending?: boolean }) { this.orders.push({ column, ascending: opts?.ascending !== false }); return this; }
  limit(n: number) { this.limitCount = n; return this; }
  range(from: number, to: number) { this.rangeFrom = from; this.rangeTo = to; return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }

  private run(): Result {
    if (this.write) return { data: null, error: READ_ONLY };
    let rows = (this.db as unknown as Record<string, Row[]>)[this.table];
    if (!rows) return { data: null, error: { message: `Demo mode has no table "${this.table}".` } };
    rows = rows.filter((r) => this.filters.every((f) => f(r)));
    for (const { column, ascending } of [...this.orders].reverse()) {
      rows = [...rows].sort((a, b) => (ascending ? 1 : -1) * compare(a[column], b[column]));
    }
    const total = rows.length;
    if (this.rangeTo !== null) rows = rows.slice(this.rangeFrom, this.rangeTo + 1);
    if (this.limitCount !== null) rows = rows.slice(0, this.limitCount);
    if (this.withAuthority && this.table === "complaints") {
      rows = rows.map((r) => {
        const a = this.db.authorities.find((x) => x.id === r.authority_id);
        return { ...r, authority: a ? { id: a.id, slug: a.slug, name_en: a.name_en, name_ur: a.name_ur, short_name: a.short_name } : null };
      });
    }
    if (this.head) return { data: null, error: null, count: total };
    const count = this.wantCount ? total : null;
    if (this.one) return { data: rows[0] ?? null, error: this.one === "single" && !rows[0] ? { message: "No rows" } : null, count };
    return { data: rows, error: null, count };
  }

  then<A = Result, B = never>(onOk?: ((v: Result) => A | PromiseLike<A>) | null, onErr?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return Promise.resolve().then(() => this.run()).then(onOk, onErr);
  }
}

function rpc(db: Tables, name: string, args: { p_since?: string | null } | undefined): Result {
  const since = args?.p_since ? Date.parse(args.p_since) : null;
  const inPeriod = (iso: unknown) => since === null || Date.parse(String(iso)) >= since;

  if (name === "authority_ranking_stats") {
    const base = db.complaints.filter(
      (c) => c.authority_id && !["rejected", "pending_review"].includes(String(c.status)) && inPeriod(c.published_at ?? c.created_at)
    );
    const byAuthority = new Map<string, Row[]>();
    for (const c of base) byAuthority.set(String(c.authority_id), [...(byAuthority.get(String(c.authority_id)) ?? []), c]);
    const data = [...byAuthority.entries()].map(([authority_id, list]) => {
      const solved = list.filter((c) => c.resolved_by === "department" && c.status === "resolved_department");
      const days = solved.filter((c) => c.resolved_at).map((c) => (Date.parse(String(c.resolved_at)) - Date.parse(String(c.published_at ?? c.created_at))) / DAY);
      return {
        authority_id,
        total_received: list.length,
        total_resolved: solved.length,
        avg_resolution_days: days.length ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10 : null,
        pending_count: list.filter((c) => ["published", "in_progress"].includes(String(c.status))).length,
        overdue_count: list.filter((c) => c.is_overdue && ["published", "in_progress", "citizen_fix_pending_verification", "reopened"].includes(String(c.status))).length,
        reopened_count: list.filter((c) => c.status === "reopened").length,
      };
    });
    return { data, error: null };
  }

  if (name === "helper_ranking_stats") {
    const usable = new Set(db.complaints.filter((c) => !c.is_sensitive && !c.is_duplicate_of).map((c) => c.id));
    const data = db.helper_profiles.map((h) => {
      const claims = db.helper_claims.filter((c) => c.helper_id === h.id && usable.has(c.complaint_id));
      return {
        helper_id: h.id,
        solved_count: claims.filter((c) => c.status === "completed" && inPeriod(c.closed_at)).length,
        rejected_count: claims.filter((c) => c.status === "rejected" && inPeriod(c.closed_at)).length,
        active_count: claims.filter((c) => c.status === "active").length,
      };
    });
    return { data, error: null };
  }

  return { data: null, error: READ_ONLY };
}

const storage = {
  from: (bucket: string) => ({
    // Demo photos are plain files of the site itself.
    getPublicUrl: (path: string) => ({ data: { publicUrl: `/images/demo/${bucket}/${path}` } }),
    createSignedUrl: async () => ({ data: null, error: READ_ONLY }),
    upload: async () => ({ data: null, error: READ_ONLY }),
    remove: async () => ({ data: null, error: READ_ONLY }),
    list: async () => ({ data: [], error: null }),
  }),
};

let cached: SupabaseClient | null = null;

/** The one in-memory demo client (built once per server process; dates are relative to that moment). */
export function getDemoClient(): SupabaseClient {
  if (cached) return cached;
  const db = build(Date.now());
  const client = {
    from: (table: string) => new DemoQuery(table, db),
    rpc: async (name: string, args?: { p_since?: string | null }) => rpc(db, name, args),
    storage,
  };
  cached = client as unknown as SupabaseClient;
  return cached;
}
