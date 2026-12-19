-- =============================================================================
-- Masla-e-Karachi - 0011: duplicate detection
-- Run AFTER 0010 (or after 0009 if 0010 is not used yet). Safe to run more than once.
--
-- 1) find_nearby_complaints(): the report form asks "is this the same problem?" and shows
--    the closest open, public complaints of the SAME category. Sensitive and pending/rejected
--    complaints are never returned. Server-only (service_role).
-- 2) authority_ranking_stats(): same as in 0004, plus an explicit "is_duplicate_of is null"
--    so a merged duplicate can never count against an authority, whatever its status.
-- =============================================================================

-- 1) Nearby complaints (box filter first, exact distance second).
create or replace function public.find_nearby_complaints(
  p_category text,
  p_lat double precision,
  p_lng double precision,
  p_radius_m integer default 150,
  p_days integer default 60,
  p_limit integer default 3
)
returns table (
  id uuid,
  description text,
  area_name text,
  town_name text,
  photo_url text,
  status text,
  affected_count integer,
  created_at timestamptz,
  distance_m integer
)
language sql
stable
set search_path = public
as $$
  with params as (
    select
      least(greatest(coalesce(p_radius_m, 150), 10), 1000)::double precision as radius_m,
      least(greatest(coalesce(p_days, 60), 1), 365) as days,
      least(greatest(coalesce(p_limit, 3), 1), 10) as lim
  ),
  candidates as (
    select
      c.id, c.description, c.area_name, c.town_name, c.photo_url, c.status, c.affected_count, c.created_at,
      -- Haversine distance in metres (earth radius 6371000 m).
      2 * 6371000 * asin(sqrt(least(1.0,
        power(sin(radians(c.latitude - p_lat) / 2), 2)
        + cos(radians(p_lat)) * cos(radians(c.latitude)) * power(sin(radians(c.longitude - p_lng) / 2), 2)
      ))) as dist
    from public.complaints c, params p
    where c.category = p_category
      and c.is_sensitive = false
      and c.is_duplicate_of is null
      and c.status in ('published', 'in_progress', 'citizen_fix_pending_verification', 'reopened')
      and coalesce(c.published_at, c.created_at) >= now() - make_interval(days => p.days)
      -- 1 degree of latitude is about 111,320 m; longitude shrinks with cos(latitude).
      and c.latitude between p_lat - p.radius_m / 111320.0 and p_lat + p.radius_m / 111320.0
      and c.longitude between p_lng - p.radius_m / (111320.0 * greatest(cos(radians(p_lat)), 0.01))
                          and p_lng + p.radius_m / (111320.0 * greatest(cos(radians(p_lat)), 0.01))
  )
  select
    k.id, k.description, k.area_name, k.town_name, k.photo_url, k.status, k.affected_count, k.created_at,
    round(k.dist)::integer as distance_m
  from candidates k, params p
  where k.dist <= p.radius_m
  order by k.dist asc, k.created_at asc
  limit (select lim from params);
$$;

-- Helps the box filter. Partial: only rows that can ever be suggested.
create index if not exists complaints_nearby_idx
  on public.complaints (category, latitude, longitude)
  where is_sensitive = false and is_duplicate_of is null;

revoke all on function public.find_nearby_complaints(text, double precision, double precision, integer, integer, integer) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.find_nearby_complaints(text, double precision, double precision, integer, integer, integer) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.find_nearby_complaints(text, double precision, double precision, integer, integer, integer) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.find_nearby_complaints(text, double precision, double precision, integer, integer, integer) to service_role;
  end if;
end $$;

-- 2) Ranking: same body as 0004, one extra condition (is_duplicate_of is null).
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
      and c.is_duplicate_of is null
      and c.status not in ('rejected', 'pending_review')
      and (p_since is null or coalesce(c.published_at, c.created_at) >= p_since)
  )
  select
    b.authority_id,
    count(*)::bigint as total_received,
    count(*) filter (where b.resolved_by = 'department' and b.status = 'resolved_department')::bigint as total_resolved,
    round(
      (avg(extract(epoch from (b.resolved_at - b.clock_start)) / 86400.0)
        filter (where b.resolved_by = 'department' and b.status = 'resolved_department' and b.resolved_at is not null))::numeric,
      1
    ) as avg_resolution_days,
    count(*) filter (where b.status in ('published', 'in_progress'))::bigint as pending_count,
    count(*) filter (
      where b.is_overdue
        and b.status in ('published', 'in_progress', 'citizen_fix_pending_verification', 'reopened')
    )::bigint as overdue_count,
    count(*) filter (where b.status = 'reopened')::bigint as reopened_count
  from base b
  group by b.authority_id;
$$;

revoke all on function public.authority_ranking_stats(timestamptz) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.authority_ranking_stats(timestamptz) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.authority_ranking_stats(timestamptz) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.authority_ranking_stats(timestamptz) to service_role;
  end if;
end $$;
