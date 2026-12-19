-- =============================================================================
-- Masla-e-Karachi - 0004: ranking aggregation + overdue check in SQL (P10)
-- Run AFTER 0003_vote_rounds.sql. Safe to run more than once.
-- Both functions are server-only (service_role); the browser can never call them.
--
-- "Start of the clock" for a complaint = published_at (set by the moderator),
-- falling back to created_at while moderation does not exist yet. Time spent
-- waiting in moderation therefore never counts against an authority.
-- =============================================================================

-- 1) Ranking numbers, one row per authority that has complaints in the period.
--    p_since = null means "all time".
create or replace function public.authority_ranking_stats(p_since timestamptz default null)
returns table (
  authority_id uuid,
  total_received bigint,
  total_resolved bigint,
  avg_resolution_days numeric,
  pending_count bigint,
  overdue_count bigint,
  reopened_count bigint
)
language sql
stable
set search_path = public
as $$
  with base as (
    select
      c.*,
      coalesce(c.published_at, c.created_at) as clock_start
    from public.complaints c
    where c.authority_id is not null
      and c.status not in ('rejected', 'pending_review')
      and (p_since is null or coalesce(c.published_at, c.created_at) >= p_since)
  )
  select
    b.authority_id,
    count(*)::bigint as total_received,
    -- Only fixes done BY the department count for the department (Section 12, point 4).
    count(*) filter (where b.resolved_by = 'department' and b.status = 'resolved_department')::bigint as total_resolved,
    round(
      (avg(extract(epoch from (b.resolved_at - b.clock_start)) / 86400.0)
        filter (where b.resolved_by = 'department' and b.status = 'resolved_department' and b.resolved_at is not null))::numeric,
      1
    ) as avg_resolution_days,
    count(*) filter (where b.status in ('published', 'in_progress'))::bigint as pending_count,
    -- Only problems that are STILL unresolved and overdue (reopened ones included).
    count(*) filter (
      where b.is_overdue
        and b.status in ('published', 'in_progress', 'citizen_fix_pending_verification', 'reopened')
    )::bigint as overdue_count,
    count(*) filter (where b.status = 'reopened')::bigint as reopened_count
  from base b
  group by b.authority_id;
$$;

-- 2) Daily overdue check. One atomic call so two cron runs can never double-flag.
--    - flags open complaints older than p_days (reopened ones count from the moment they were reopened)
--    - sets was_overdue = true (history stays forever)
--    - clears is_overdue on complaints that got resolved meanwhile
--    Returns what changed: kind = 'overdue' (newly flagged) or 'cleared'.
create or replace function public.run_overdue_check(p_days integer default 7)
returns table (complaint_id uuid, authority_id uuid, kind text)
language plpgsql
set search_path = public
as $$
begin
  return query
  with flagged as (
    update public.complaints c
    set is_overdue = true,
        was_overdue = true,
        overdue_at = now()
    where c.is_overdue = false
      and c.status in ('published', 'in_progress', 'reopened')
      and coalesce(
            case when c.status = 'reopened' then (
              select max(s.created_at) from public.status_updates s
              where s.complaint_id = c.id and s.status = 'reopened'
            ) end,
            c.published_at,
            c.created_at
          ) < now() - make_interval(days => p_days)
    returning c.id, c.authority_id
  ),
  cleared as (
    update public.complaints c
    set is_overdue = false
    where c.is_overdue = true
      and c.status in ('resolved_department', 'resolved_community', 'rejected')
    returning c.id, c.authority_id
  )
  select f.id, f.authority_id, 'overdue'::text from flagged f
  union all
  select k.id, k.authority_id, 'cleared'::text from cleared k;
end;
$$;

-- 3) Lock both functions down to the server (service role) only.
revoke all on function public.authority_ranking_stats(timestamptz) from public;
revoke all on function public.run_overdue_check(integer) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.authority_ranking_stats(timestamptz) from anon;
    revoke all on function public.run_overdue_check(integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.authority_ranking_stats(timestamptz) from authenticated;
    revoke all on function public.run_overdue_check(integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.authority_ranking_stats(timestamptz) to service_role;
    grant execute on function public.run_overdue_check(integer) to service_role;
  end if;
end $$;

-- 4) Rank queries filter on the clock start; help them a little.
create index if not exists complaints_authority_status_idx on public.complaints (authority_id, status);
