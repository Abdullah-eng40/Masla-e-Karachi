-- =============================================================================
-- Masla-e-Karachi - 0005: contact messages / "this complaint is wrong" reports /
-- takedown requests (Page 14: Contact / Abuse Report / FAQ)
-- Run AFTER 0001-0004. Safe to run more than once.
-- Written by the contact form through POST /api/contact (service role only).
-- =============================================================================

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'general',
  message text not null,
  -- what the sender typed (complaint link or id); complaint_id is filled only when it matched a real complaint
  complaint_ref text,
  complaint_id uuid references public.complaints(id) on delete set null,
  -- OPTIONAL: only if the sender wants a reply. The site never requires it.
  reply_contact text,
  ip_hash text,
  status text not null default 'new',
  created_at timestamptz not null default now()
);

alter table public.contact_messages drop constraint if exists contact_messages_kind_check;
alter table public.contact_messages
  add constraint contact_messages_kind_check
  check (kind in ('general', 'false_complaint', 'takedown'));

alter table public.contact_messages drop constraint if exists contact_messages_status_check;
alter table public.contact_messages
  add constraint contact_messages_status_check
  check (status in ('new', 'in_review', 'closed'));

create index if not exists contact_messages_status_created_idx
  on public.contact_messages (status, created_at desc);
create index if not exists contact_messages_complaint_id_idx
  on public.contact_messages (complaint_id);

-- Same security model as the other tables: RLS on, no browser access at all.
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
comment on table public.contact_messages is 'RLS on, no anon/authenticated policy: server (service role) access only.';
