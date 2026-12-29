-- ============================================================================
-- OFFERINGS AS DATA, step 1 of 2: tables and storage (safe to re-run)
-- ----------------------------------------------------------------------------
-- Run this BEFORE the code that uses it goes live. It only adds things; nothing
-- that exists today reads or writes them.
--
-- An offering's listing fields (its address, status, category, images, schedule
-- rules, ...) are saved inside catalog.offerings (jsonb, row 'live') next to its
-- prices, so they need no column of their own. See shared/catalog.js.
-- The same statements are in supabase/schema.sql.
-- ============================================================================

-- Waitlist sign-ups from the homepage ("tell me when this opens"), one per person per offering
create table if not exists public.interest (
  id           uuid primary key default gen_random_uuid(),
  offering_id  text not null,                 -- the offering's id in catalog.offerings
  email        text not null,
  name         text,
  locale       text not null default 'en',    -- 'en' | 'es'
  src          text,                          -- where the sign-up came from, e.g. 'home'
  created_at   timestamptz not null default now(),
  user_agent   text
);
create unique index if not exists interest_offering_email_idx on public.interest (offering_id, email);

-- One row per sign-up attempt, to stop one address (IP) from flooding the form.
-- ip_hash is a keyed fingerprint, never the address itself. Rows older than a day are deleted by the server.
create table if not exists public.interest_hits (
  ip_hash     text not null,
  created_at  timestamptz not null default now()
);
create index if not exists interest_hits_idx on public.interest_hits (ip_hash, created_at);

-- Only the server (service key) reads or writes these: row level security is on and there are no policies
alter table public.interest      enable row level security;
alter table public.interest_hits enable row level security;
revoke all on table public.interest      from anon, authenticated;
revoke all on table public.interest_hits from anon, authenticated;
grant select, insert, update, delete on table public.interest      to service_role;
grant select, insert, update, delete on table public.interest_hits to service_role;

-- Offering photos shown on the homepage and the booking page: anyone can view a file by its link,
-- only the server can add or remove one (max 3 MB, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('offerings', 'offerings', true, 3145728, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true;

notify pgrst, 'reload schema';
