-- =============================================================================
-- Masla-e-Karachi - 0013: photo checks (hints for moderators)
-- Run AFTER 0012. Safe to run more than once.
--
-- Three hints about the photo of a complaint (or of a "fixed" claim). They only help the
-- moderators spot a doubtful photo; nothing is ever rejected automatically.
--
--   photo_hash       8x8 "average hash" of the photo as 16 hex characters. The same photo uploaded
--                    again gives the same hash, so a re-used photo can be found.
--   photo_gps_match  true  = the photo's GPS position was close to the complaint pin
--                    false = it was far away
--                    null  = the photo had no GPS (or it was not checked)
--                    ONLY this yes / no is stored. The real GPS position is never saved anywhere.
--   photo_ai_flag    true  = the file itself said it was made by AI (C2PA / IPTC mark).
--                    false does NOT prove the photo is real.
--
-- Who can read them: only the server (service role). complaints already has no browser access
-- (see policies.sql); the revoke below repeats that so a later grant cannot expose these columns.
-- =============================================================================

alter table public.complaints add column if not exists photo_hash text;
alter table public.complaints add column if not exists photo_gps_match boolean;
alter table public.complaints add column if not exists photo_ai_flag boolean not null default false;

-- 16 lowercase hex characters, or no hash at all.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'complaints_photo_hash_format_check') then
    alter table public.complaints
      add constraint complaints_photo_hash_format_check
      check (photo_hash is null or photo_hash ~ '^[0-9a-f]{16}$');
  end if;
end $$;

-- "Was this photo used before?" looks complaints up by hash.
create index if not exists complaints_photo_hash_idx on public.complaints (photo_hash) where photo_hash is not null;

-- Server-only, like the rest of complaints.
revoke all on public.complaints from anon, authenticated;

comment on column public.complaints.photo_hash is 'Moderator hint: 8x8 average hash (16 hex). Server only.';
comment on column public.complaints.photo_gps_match is 'Moderator hint: photo GPS close to the pin (true), far (false), unknown (null). The real GPS is never stored. Server only.';
comment on column public.complaints.photo_ai_flag is 'Moderator hint: the file said it was made by AI. false does not prove the photo is real. Server only.';
