-- 0016: find complaints whose photo looks the same, inside the database.
--
-- Why: after a "this is fixed" photo is saved, the server checks whether the same picture was used by another
-- complaint. Until now it downloaded the photo fingerprints of the newest 2000 complaints and compared them in
-- Node. That gets slow as the site grows and silently ignores older complaints. This function does the same
-- comparison in the database over ALL complaints and returns only the matching ids.
--
-- photo_hash is 16 hex characters (a 64-bit fingerprint, see 0013). The distance is the number of bits that
-- differ: 0 = the same picture. The server asks for p_max_distance = 2 (SAME_PHOTO_MAX_DISTANCE in the route).
--
-- Server only (service_role). Safe to run many times. If this migration is not run yet, the server falls back
-- to the old scan, so a fix is never blocked.

create or replace function public.find_similar_photo_hashes(
  p_hash text,
  p_max_distance integer,
  p_exclude uuid default null
)
returns table (id uuid)
language sql
stable
set search_path = public, pg_temp
as $$
  select c.id
  from public.complaints c
  where p_hash ~ '^[0-9a-f]{16}$'
    and p_max_distance between 0 and 64
    and c.photo_hash is not null
    and c.photo_hash ~ '^[0-9a-f]{16}$'
    and (p_exclude is null or c.id <> p_exclude)
    and bit_count(('x' || c.photo_hash)::bit(64) # ('x' || p_hash)::bit(64)) <= p_max_distance
  limit 20;
$$;

revoke all on function public.find_similar_photo_hashes(text, integer, uuid) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function public.find_similar_photo_hashes(text, integer, uuid) from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.find_similar_photo_hashes(text, integer, uuid) from authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.find_similar_photo_hashes(text, integer, uuid) to service_role;
  end if;
end $$;
