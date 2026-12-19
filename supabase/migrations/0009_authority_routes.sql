-- =============================================================================
-- Masla-e-Karachi - 0009: authority_routes
-- Run AFTER 0008. Safe to run more than once.
--
-- Who gets a complaint is decided by (town + category) instead of category only.
-- The app (src/lib/authority-routing.ts) looks in this order:
--   1. a row with the complaint's town_key and category,
--   2. a row with town_key NULL and the category (the default for that category),
--   3. the old authorities.categories list (only if there is no route at all).
-- Several rows can match; the LOWEST priority number wins, so the answer never
-- depends on the order the database happens to return rows in.
--
-- town_key is the town name in lower case, punctuation as single spaces and no
-- trailing word "town" (for example the pin's town "Gulshan-e-Iqbal Town" gives
-- 'gulshan e iqbal'). To send one town's complaints to a different office, add a row:
--
--   insert into public.authority_routes (category, town_key, authority_id, priority)
--   select 'garbage', 'korangi', id, 10 from public.authorities where slug = 'some-office-slug';
--
-- Sensitive complaints are never geocoded (their town is just 'Karachi'), so they
-- always use the default row of their category.
-- =============================================================================

create table if not exists public.authority_routes (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  -- NULL = default for every town
  town_key text,
  authority_id uuid not null references public.authorities(id) on delete cascade,
  priority integer not null default 100,
  created_at timestamptz not null default now()
);

alter table public.authority_routes drop constraint if exists authority_routes_category_check;
alter table public.authority_routes
  add constraint authority_routes_category_check check (
    category in (
      'gutter_sewerage',
      'road_pothole',
      'garbage',
      'water_supply',
      'electricity',
      'gas',
      'street_light',
      'sensitive_activity'
    )
  );

alter table public.authority_routes drop constraint if exists authority_routes_town_key_check;
alter table public.authority_routes
  add constraint authority_routes_town_key_check
  check (town_key is null or (town_key <> '' and town_key = lower(btrim(town_key))));

-- One row per (category, town, priority): two routes can never tie.
create unique index if not exists authority_routes_unique_idx
  on public.authority_routes (category, coalesce(town_key, ''), priority);
create index if not exists authority_routes_category_idx on public.authority_routes (category);

-- Default routes: copy what authorities.categories says today (same data as seed.sql Part A).
-- If two authorities list the same category, the one with the smaller slug gets priority 100,
-- the next 110, and so on.
insert into public.authority_routes (category, town_key, authority_id, priority)
select t.category, null, t.authority_id,
       100 + (row_number() over (partition by t.category order by t.slug, t.authority_id) - 1)::integer * 10
from (
  select c as category, a.id as authority_id, a.slug
  from public.authorities a, unnest(a.categories) as c
  where c in ('gutter_sewerage', 'road_pothole', 'garbage', 'water_supply',
              'electricity', 'gas', 'street_light', 'sensitive_activity')
) t
on conflict do nothing;

-- Same security model as the other tables: RLS on, no browser access at all.
alter table public.authority_routes enable row level security;
revoke all on public.authority_routes from anon, authenticated;
comment on table public.authority_routes is 'RLS on, no anon/authenticated policy: server (service role) access only.';
