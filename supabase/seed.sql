-- =============================================================================
-- Masla-e-Karachi - seed data (PRODUCTION SAFE)
-- Run LAST: after the migrations 0001-0011 and policies.sql, in the order given
-- in supabase/README.md. Safe to run many times.
-- NOTE: policies.sql and seed.sql are NOT in supabase/migrations/, so
-- `supabase db push` does not run them. Run them by hand (SQL Editor).
--
-- This file contains ONLY the required data (authorities + default routes).
-- It has NO demo complaints, so it is safe on the live site.
-- Demo complaints live in supabase/seed-demo.sql (development only, never production).
--
-- `categories` must match the category ids in
-- src/components/report/CategoryStep.tsx and src/app/_lib/categories.ts.
--
-- Categories (masla 28): electricity, gas and street_light are separate ids.
-- K-Electric owns electricity + street_light, SSGC owns gas. Old complaints
-- with 'electricity_gas_light' are converted by migration 0008_split_categories.sql.
--
-- Routing (masla 29): the app picks the authority from public.authority_routes
-- (town + category), see migration 0009. This file fills the default routes
-- (no town) from the `categories` lists below.
-- =============================================================================

-- ---------------------------------------------------------------- PART A ----
insert into public.authorities (slug, name_en, name_ur, short_name, categories) values
  ('kwsc',       'Karachi Water and Sewerage Corporation', 'کراچی واٹر اینڈ سیوریج کارپوریشن', 'KWSC',  array['gutter_sewerage', 'water_supply']),
  ('kmc',        'Karachi Metropolitan Corporation',       'کراچی میٹروپولیٹن کارپوریشن',       'KMC',   array['road_pothole']),
  ('sswmb',      'Sindh Solid Waste Management Board',     'سندھ سالڈ ویسٹ مینجمنٹ بورڈ',       'SSWMB', array['garbage']),
  ('k-electric', 'K-Electric',                             'کے الیکٹرک',                        'KE',    array['electricity', 'street_light']),
  ('ssgc',       'Sui Southern Gas Company',                'سوئی سدرن گیس کمپنی',              'SSGC',  array['gas']),
  ('police',     'Karachi Police',                         'کراچی پولیس',                       'Police',array['sensitive_activity'])
on conflict (slug) do update
  set name_en    = excluded.name_en,
      name_ur    = excluded.name_ur,
      short_name = excluded.short_name,
      categories = excluded.categories;

-- Default routes (no town): one per authority + category. Rows that already exist are kept.
-- If two authorities list the same category, the smaller slug gets priority 100, the next 110, ...
insert into public.authority_routes (category, town_key, authority_id, priority)
select t.category, null, t.authority_id,
       100 + (row_number() over (partition by t.category order by t.slug, t.authority_id) - 1)::integer * 10
from (
  select c as category, a.id as authority_id, a.slug
  from public.authorities a, unnest(a.categories) as c
) t
on conflict do nothing;
