-- =============================================================================
-- 0008 - split 'electricity_gas_light' into electricity / gas / street_light
-- Safe to run more than once.
--
-- What it does:
--   1. Drops complaints_category_check (made in 0002) so the rows can change.
--   2. Converts old rows from 'electricity_gas_light' to 'electricity'. Those
--      rows were already routed to K-Electric, so authority_id does not change.
--      The old text cannot tell gas from street light; if you know a row was
--      about gas or a street light, change it by hand afterwards.
--   3. Creates the check again with the three new ids (the old id is no longer
--      accepted, the app never sends it any more).
--   4. Points K-Electric at electricity + street_light and SSGC at gas.
-- =============================================================================

alter table public.complaints drop constraint if exists complaints_category_check;

update public.complaints
   set category = 'electricity'
 where category = 'electricity_gas_light';

alter table public.complaints
  add constraint complaints_category_check check (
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

-- Same rows as supabase/seed.sql Part A for these two authorities.
insert into public.authorities (slug, name_en, name_ur, short_name, categories) values
  ('k-electric', 'K-Electric',               'کے الیکٹرک',          'KE',   array['electricity', 'street_light']),
  ('ssgc',       'Sui Southern Gas Company',  'سوئی سدرن گیس کمپنی', 'SSGC', array['gas'])
on conflict (slug) do update
  set name_en    = excluded.name_en,
      name_ur    = excluded.name_ur,
      short_name = excluded.short_name,
      categories = excluded.categories;
