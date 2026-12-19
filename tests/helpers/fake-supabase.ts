import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Tiny in-memory stand-in for the Supabase query builder, just big enough for
 * the code under test (select / insert / update / upsert / delete with eq, in,
 * neq, gte, lt, order, limit, range, single, maybeSingle, head-count, rpc).
 * It returns whole rows and ignores the column list of select().
 * Methods it does not know (or, not, ilike ...) throw, so a test never
 * passes by accident on a query the fake silently ignored.
 */

export type Row = Record<string, unknown>;
type Op = "select" | "insert" | "update" | "upsert" | "delete";
type Failure = { table: string; op: Op; message: string; times: number };
interface Result {
  data: unknown;
  error: { message: string; code?: string } | null;
  count?: number | null;
}
type Filter = { kind: "eq" | "neq" | "in" | "gte" | "lt"; col: string; val: unknown };

/**
 * Helpers (migration 0012). Column defaults the real database fills in on insert, and the unique
 * rules the real database enforces. A violated rule returns the Postgres error code 23505, like
 * PostgREST does, so the API can turn it into a 409.
 */
const COLUMN_DEFAULTS: Record<string, () => Row> = {
  // Photo checks (migration 0013): photo_hash and photo_gps_match stay null until a photo was checked.
  complaints: () => ({ photo_hash: null, photo_gps_match: null, photo_ai_flag: false }),
  helper_profiles: () => ({ is_verified: false, is_active: true }),
  helper_credentials: () => ({ is_active: true, last_used_at: null, revoked_at: null }),
  helper_claims: () => ({ status: "active", claimed_at: new Date().toISOString(), closed_at: null }),
};
/** helper_claims has claimed_at instead of created_at. */
const NO_CREATED_AT = new Set(["helper_claims"]);
const UNIQUE_RULES: Record<string, { name: string; col: string; onlyWhen?: { col: string; val: unknown } }[]> = {
  helper_profiles: [{ name: "helper_profiles_slug_key", col: "slug" }],
  helper_credentials: [{ name: "helper_credentials_token_hash_key", col: "token_hash" }],
  helper_claims: [
    // one ACTIVE claim per complaint
    { name: "helper_claims_one_active_idx", col: "complaint_id", onlyWhen: { col: "status", val: "active" } },
  ],
};

export class FakeSupabase {
  tables: Record<string, Row[]> = {};
  rpcResults: Record<string, unknown> = {};
  rpcCalls: { name: string; args: unknown }[] = [];
  private failures: Failure[] = [];

  /** Files "stored" through storage.from(bucket).upload(...): one entry per file. */
  files: { bucket: string; path: string; contentType?: string; createdAt?: string; content?: Buffer }[] = [];
  private uploadFailures = 0;

  /** Make the next `times` uploads fail. */
  failNextUpload(times = 1): this {
    this.uploadFailures += times;
    return this;
  }

  /** Minimal stand-in for supabase.storage (upload / download / remove / getPublicUrl / list). */
  storage = {
    from: (bucket: string) => ({
      upload: async (path: string, _body: unknown, options?: { contentType?: string }) => {
        if (this.uploadFailures > 0) {
          this.uploadFailures -= 1;
          return { data: null, error: { message: "upload failed" } };
        }
        this.files.push({ bucket, path, contentType: options?.contentType, content: Buffer.isBuffer(_body) ? _body : undefined });
        return { data: { path }, error: null };
      },
      // Only a file that was given `content` can be downloaded; any other file answers "not found".
      download: async (path: string) => {
        const file = this.files.find((f) => f.bucket === bucket && f.path === path);
        if (!file?.content) return { data: null, error: { message: "not found" } };
        return { data: new Blob([new Uint8Array(file.content)]), error: null };
      },
      remove: async (paths: string[]) => {
        this.files = this.files.filter((f) => !(f.bucket === bucket && paths.includes(f.path)));
        return { data: [], error: null };
      },
      getPublicUrl: (path: string) => ({
        data: { publicUrl: `https://fake.supabase.co/storage/v1/object/public/${bucket}/${path}` },
      }),
      list: async (folder: string) => ({
        data: this.files
          .filter((f) => f.bucket === bucket && f.path.startsWith(`${folder}/`))
          .map((f) => ({ name: f.path.slice(folder.length + 1), created_at: f.createdAt ?? null })),
        error: null,
      }),
    }),
  };

  seed(table: string, rows: Row[]): this {
    this.tables[table] = [...(this.tables[table] ?? []), ...rows.map((r) => ({ ...r }))];
    return this;
  }

  rows(table: string): Row[] {
    return this.tables[table] ?? [];
  }

  /** Make the next `times` calls of `op` on `table` return an error. */
  failNext(table: string, op: Op, message = "boom", times = 1): this {
    this.failures.push({ table, op, message, times });
    return this;
  }

  consumeFailure(table: string, op: Op): string | null {
    const hit = this.failures.find((f) => f.table === table && f.op === op && f.times > 0);
    if (!hit) return null;
    hit.times -= 1;
    return hit.message;
  }

  from(table: string): Query {
    return new Query(this, table);
  }

  rpc(name: string, args: unknown): Promise<Result> {
    this.rpcCalls.push({ name, args });
    // A test can always fix the answer by hand with rpcResults[name].
    if (this.rpcResults[name] !== undefined) return Promise.resolve({ data: this.rpcResults[name], error: null });
    if (name === "helper_ranking_stats") {
      return Promise.resolve({ data: this.helperRankingStats(args), error: null });
    }
    if (name === "expire_helper_claims") {
      return Promise.resolve({ data: this.expireHelperClaims(), error: null });
    }
    return Promise.resolve({ data: [], error: null });
  }

  /**
   * Same rules as the SQL function in 0012: verified + active helpers only; sensitive complaints and
   * merged duplicates never count; solved / rejected are limited by p_since (closed_at), active is "right now".
   * Returns raw counts only - the score is computed in src/lib/helper-ranking.ts.
   */
  private helperRankingStats(args: unknown): Row[] {
    const since = (args as { p_since?: string | null } | null | undefined)?.p_since ?? null;
    const complaints = this.rows("complaints");
    const counted = this.rows("helper_claims").filter((c) => {
      const complaint = complaints.find((k) => k.id === c.complaint_id);
      return !!complaint && complaint.is_sensitive !== true && !complaint.is_duplicate_of;
    });
    const inPeriod = (c: Row) => since === null || (typeof c.closed_at === "string" && c.closed_at >= since);
    return this.rows("helper_profiles")
      .filter((p) => p.is_verified === true && p.is_active === true)
      .map((p) => {
        const mine = counted.filter((c) => c.helper_id === p.id);
        return {
          helper_id: p.id,
          solved_count: mine.filter((c) => c.status === "completed" && inPeriod(c)).length,
          rejected_count: mine.filter((c) => c.status === "rejected" && inPeriod(c)).length,
          active_count: mine.filter((c) => c.status === "active").length,
        };
      });
  }

  /** Same as the SQL function in 0012: active claims past expires_at become expired; returns those claims. */
  private expireHelperClaims(): Row[] {
    const now = new Date().toISOString();
    const done: Row[] = [];
    for (const c of this.rows("helper_claims")) {
      if (c.status === "active" && typeof c.expires_at === "string" && c.expires_at <= now) {
        c.status = "expired";
        c.closed_at = now;
        done.push({ claim_id: c.id, complaint_id: c.complaint_id, helper_id: c.helper_id });
      }
    }
    return done;
  }

  /** The fake typed as the real client, for functions that take a SupabaseClient. */
  asClient(): SupabaseClient {
    return this as unknown as SupabaseClient;
  }
}

class Query implements PromiseLike<Result> {
  private op: Op = "select";
  private filters: Filter[] = [];
  private payload: Row[] = [];
  private returning = false;
  private head = false;
  private wantCount = false;
  private mode: "many" | "single" | "maybeSingle" = "many";
  private conflictKeys: string[] = [];
  private limitN: number | null = null;
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private orders: { col: string; asc: boolean }[] = [];

  constructor(
    private fake: FakeSupabase,
    private table: string
  ) {}

  select(_columns?: string, opts?: { count?: "exact"; head?: boolean }): this {
    if (this.op !== "select") this.returning = true;
    if (opts?.count === "exact") this.wantCount = true;
    if (opts?.head) this.head = true;
    return this;
  }

  insert(values: Row | Row[]): this {
    this.op = "insert";
    this.payload = Array.isArray(values) ? values : [values];
    return this;
  }

  upsert(values: Row | Row[], opts?: { onConflict?: string }): this {
    this.op = "upsert";
    this.payload = Array.isArray(values) ? values : [values];
    this.conflictKeys = (opts?.onConflict ?? "id").split(",").map((k) => k.trim());
    return this;
  }

  update(values: Row): this {
    this.op = "update";
    this.payload = [values];
    return this;
  }

  delete(opts?: { count?: "exact" }): this {
    this.op = "delete";
    if (opts?.count === "exact") this.wantCount = true;
    return this;
  }

  eq(col: string, val: unknown): this {
    this.filters.push({ kind: "eq", col, val });
    return this;
  }
  neq(col: string, val: unknown): this {
    this.filters.push({ kind: "neq", col, val });
    return this;
  }
  in(col: string, val: unknown[]): this {
    this.filters.push({ kind: "in", col, val });
    return this;
  }
  gte(col: string, val: unknown): this {
    this.filters.push({ kind: "gte", col, val });
    return this;
  }
  lt(col: string, val: unknown): this {
    this.filters.push({ kind: "lt", col, val });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }): this {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }
  limit(n: number): this {
    this.limitN = n;
    return this;
  }
  /** Like PostgREST: both ends are inclusive, the count (if asked) is the total BEFORE paging. */
  range(from: number, to: number): this {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }
  single(): this {
    this.mode = "single";
    return this;
  }
  maybeSingle(): this {
    this.mode = "maybeSingle";
    return this;
  }

  // Anything else is not supported on purpose.
  or(): never {
    throw new Error("FakeSupabase: .or() is not supported");
  }
  not(): never {
    throw new Error("FakeSupabase: .not() is not supported");
  }
  ilike(): never {
    throw new Error("FakeSupabase: .ilike() is not supported");
  }

  then<R1 = Result, R2 = never>(
    onfulfilled?: ((value: Result) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null
  ): PromiseLike<R1 | R2> {
    return Promise.resolve()
      .then(() => this.execute())
      .then(onfulfilled, onrejected);
  }

  private matches(row: Row): boolean {
    return this.filters.every(({ kind, col, val }) => {
      const cell = row[col];
      switch (kind) {
        case "eq":
          return cell === val;
        case "neq":
          return cell !== val;
        case "in":
          return (val as unknown[]).includes(cell);
        case "gte":
          return typeof cell === "string" && cell >= String(val);
        case "lt":
          return typeof cell === "string" && cell < String(val);
      }
    });
  }

  private finish(rows: Row[], count: number | null, isWrite: boolean): Result {
    if (isWrite && !this.returning) return { data: null, error: null, count };
    const copies = rows.map((r) => ({ ...r }));
    if (this.mode === "single") {
      if (copies.length !== 1) return { data: null, error: { message: "Expected exactly one row" }, count };
      return { data: copies[0], error: null, count };
    }
    if (this.mode === "maybeSingle") {
      if (copies.length > 1) return { data: null, error: { message: "More than one row returned" }, count };
      return { data: copies[0] ?? null, error: null, count };
    }
    return { data: copies, error: null, count };
  }

  private execute(): Result {
    const failure = this.fake.consumeFailure(this.table, this.op);
    if (failure) return { data: null, error: { message: failure }, count: null };

    const all = (this.fake.tables[this.table] ??= []);
    const now = new Date().toISOString();

    switch (this.op) {
      case "select": {
        let rows = all.filter((r) => this.matches(r));
        const total = rows.length;
        for (const { col, asc } of [...this.orders].reverse()) {
          rows = [...rows].sort((a, b) => {
            const x = a[col] as number | string;
            const y = b[col] as number | string;
            return x === y ? 0 : (x > y ? 1 : -1) * (asc ? 1 : -1);
          });
        }
        if (this.rangeFrom !== null && this.rangeTo !== null) rows = rows.slice(this.rangeFrom, this.rangeTo + 1);
        if (this.limitN !== null) rows = rows.slice(0, this.limitN);
        if (this.head) return { data: null, error: null, count: total };
        return this.finish(rows, this.wantCount ? total : null, false);
      }
      case "insert": {
        const added: Row[] = this.payload.map((p) => ({
          id: randomUUID(),
          ...(NO_CREATED_AT.has(this.table) ? {} : { created_at: now }),
          ...(COLUMN_DEFAULTS[this.table]?.() ?? {}),
          ...p,
        }));
        // All or nothing, like one SQL statement: check every new row before adding any.
        const seen = [...all];
        for (const row of added) {
          for (const rule of UNIQUE_RULES[this.table] ?? []) {
            if (rule.onlyWhen && row[rule.onlyWhen.col] !== rule.onlyWhen.val) continue;
            const clash = seen.some(
              (r) =>
                r[rule.col] === row[rule.col] && (!rule.onlyWhen || r[rule.onlyWhen.col] === rule.onlyWhen.val)
            );
            if (clash) {
              return {
                data: null,
                error: { message: `duplicate key value violates unique constraint "${rule.name}"`, code: "23505" },
                count: null,
              };
            }
          }
          seen.push(row);
        }
        all.push(...added);
        return this.finish(added, null, true);
      }
      case "upsert": {
        const touched: Row[] = [];
        for (const p of this.payload) {
          const existing = all.find((r) => this.conflictKeys.every((k) => r[k] === p[k]));
          if (existing) {
            Object.assign(existing, p);
            touched.push(existing);
          } else {
            const row = { id: randomUUID(), created_at: now, ...p };
            all.push(row);
            touched.push(row);
          }
        }
        return this.finish(touched, null, true);
      }
      case "update": {
        const hit = all.filter((r) => this.matches(r));
        for (const row of hit) Object.assign(row, this.payload[0]);
        return this.finish(hit, null, true);
      }
      case "delete": {
        const hit = all.filter((r) => this.matches(r));
        this.fake.tables[this.table] = all.filter((r) => !hit.includes(r));
        return this.finish(hit, this.wantCount ? hit.length : null, true);
      }
    }
  }
}
