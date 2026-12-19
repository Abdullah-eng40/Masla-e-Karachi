-- =============================================================================
-- Masla-e-Karachi - 0003: verification rounds for community votes (P09)
-- Run AFTER 0002_hardening.sql. Safe to run more than once.
-- MUST be run together with the P09 code: /api/affected now upserts on
-- (complaint_id, voter_hash, vote_group, round).
-- =============================================================================

alter table public.complaint_votes add column if not exists round integer not null default 0;

-- 1) Drop the OLD unique rule (complaint_id, voter_hash, vote_group), whatever
--    name Postgres gave it, so the same voter can vote again in a NEW round.
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.complaint_votes'::regclass
      and con.contype = 'u'
      and (
        select array_agg(att.attname::text order by att.attname::text collate "C")
        from unnest(con.conkey) as k(attnum)
        join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k.attnum
      ) = array['complaint_id', 'vote_group', 'voter_hash']::text[]
  loop
    execute format('alter table public.complaint_votes drop constraint %I', c.conname);
  end loop;
end $$;

-- 2) New unique rule: one vote per voter, per vote type, per round.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'complaint_votes_one_per_round'
  ) then
    alter table public.complaint_votes
      add constraint complaint_votes_one_per_round
      unique (complaint_id, voter_hash, vote_group, round);
  end if;
end $$;

-- 3) Fast counting of the current round.
create index if not exists complaint_votes_count_idx
  on public.complaint_votes (complaint_id, vote_group, round, vote);
