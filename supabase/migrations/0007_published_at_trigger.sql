-- =============================================================================
-- Masla-e-Karachi - 0007: set published_at automatically
-- Run AFTER 0006. Safe to run more than once (create or replace / drop trigger if exists).
--
-- published_at is the start of the overdue clock and of the ranking (see 0004). Until now it was
-- only set when someone remembered to write it by hand. This trigger fills it the moment a
-- complaint's status changes to 'published'. A value that is already set is never overwritten.
-- The admin approve route also sets it itself; both give the same result.
-- =============================================================================

create or replace function public.set_published_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'published'
     and new.status is distinct from old.status
     and new.published_at is null then
    new.published_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists complaints_set_published_at on public.complaints;
create trigger complaints_set_published_at
  before update of status on public.complaints
  for each row
  execute function public.set_published_at();

-- Optional, run by hand ONCE if you already approved complaints without published_at
-- (they are currently counted from created_at). Check the list first, then un-comment:
--
--   select id, status, created_at from public.complaints
--    where published_at is null and status not in ('pending_review', 'rejected');
--
--   update public.complaints set published_at = created_at
--    where published_at is null and status not in ('pending_review', 'rejected');
