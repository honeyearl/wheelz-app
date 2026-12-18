-- Run once in Supabase → SQL Editor → New query → Run
create table if not exists public.bookings (
  id                         text primary key,
  created_at                 timestamptz not null default now(),

  offering_id                text not null,
  offering_type              text not null,
  title                      text not null,
  meeting_point              text,
  lang                       text not null default 'en',

  guest_name                 text not null,
  guest_email                text not null,
  guest_phone                text,
  quantity                   integer not null check (quantity > 0),

  schedule_summary           text,
  booking_date               date,
  booking_time               text,
  leg1_date                  date,
  leg1_time                  text,
  leg2_date                  date,
  leg2_time                  text,
  dropoff_date               date,
  dropoff_time               text,

  base_subtotal              numeric(10,2) not null,
  tax1_amount                numeric(10,2) not null default 0,
  tax2_amount                numeric(10,2) not null default 0,
  fees                       jsonb not null default '[]'::jsonb,
  refundable_fees_total      numeric(10,2) not null default 0,
  non_refundable_fees_total  numeric(10,2) not null default 0,
  total_amount               numeric(10,2) not null,

  affiliate_id               text not null default 'direct',
  payment_intent_id          text unique,
  payment_status             text not null default 'pending_payment'
                             check (payment_status in ('pending_payment','paid','cash_due','payment_failed','canceled','refunded')),
  paid_at                    timestamptz,
  confirmation_email_sent_at timestamptz,

  waiver_status              text not null default 'pending',
  id_status                  text not null default 'pending'
);

-- If a bookings table already existed (e.g. from an earlier guide), add any missing columns.
alter table public.bookings add column if not exists offering_type              text;
alter table public.bookings add column if not exists title                      text;
alter table public.bookings add column if not exists meeting_point              text;
alter table public.bookings add column if not exists lang                       text default 'en';
alter table public.bookings add column if not exists guest_phone                text;
alter table public.bookings add column if not exists schedule_summary           text;
alter table public.bookings add column if not exists booking_date               date;
alter table public.bookings add column if not exists booking_time               text;
alter table public.bookings add column if not exists leg1_date                  date;
alter table public.bookings add column if not exists leg1_time                  text;
alter table public.bookings add column if not exists leg2_date                  date;
alter table public.bookings add column if not exists leg2_time                  text;
alter table public.bookings add column if not exists dropoff_date               date;
alter table public.bookings add column if not exists dropoff_time               text;
alter table public.bookings add column if not exists tax1_amount                numeric(10,2) default 0;
alter table public.bookings add column if not exists tax2_amount                numeric(10,2) default 0;
alter table public.bookings add column if not exists fees                       jsonb default '[]'::jsonb;
alter table public.bookings add column if not exists refundable_fees_total      numeric(10,2) default 0;
alter table public.bookings add column if not exists non_refundable_fees_total  numeric(10,2) default 0;
alter table public.bookings add column if not exists affiliate_id               text default 'direct';
alter table public.bookings add column if not exists payment_intent_id          text;
alter table public.bookings add column if not exists payment_status             text default 'pending_payment';
alter table public.bookings add column if not exists paid_at                    timestamptz;
alter table public.bookings add column if not exists confirmation_email_sent_at timestamptz;
alter table public.bookings add column if not exists waiver_status              text default 'pending';
alter table public.bookings add column if not exists id_status                  text default 'pending';
alter table public.bookings add column if not exists created_at                 timestamptz default now();
alter table public.bookings alter column payment_status set default 'pending_payment';

-- Prices/tours live in server/catalog.js, so drop any old link to an offerings table.
alter table public.bookings drop constraint if exists bookings_offering_id_fkey;

create unique index if not exists bookings_payment_intent_idx on public.bookings (payment_intent_id);

create index if not exists bookings_slot_idx on public.bookings (offering_id, booking_date, booking_time);
create index if not exists bookings_status_idx on public.bookings (payment_status, created_at);

-- Lock the table: only the server (service role key) can read/write.
-- No public policies = the browser/anon key cannot see customer data.
alter table public.bookings enable row level security;

-- Give the server (service role) access. Newer Supabase projects don't grant this automatically.
-- The browser roles (anon, authenticated) intentionally get nothing.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.bookings to service_role;

-- ============================================================================
-- WAIVERS, ID PHOTOS, CATALOG & CHANGE REQUESTS (safe to re-run)
-- ============================================================================

-- Private link token for each booking's waiver form
alter table public.bookings add column if not exists waiver_token text;

-- One row per rider who signs (a booking for 4 guests collects 4 waivers)
create table if not exists public.booking_waivers (
  id                uuid primary key default gen_random_uuid(),
  booking_id        text not null references public.bookings(id) on delete cascade,
  created_at        timestamptz not null default now(),
  signer_name       text not null,
  waiver_version    text not null,
  lang              text not null default 'en',
  terms_text        text not null,          -- exact wording the rider agreed to
  signature_path    text not null,          -- file in the private "waivers" bucket
  id_photo_path     text not null,          -- file in the private "waivers" bucket
  ip_address        text,
  user_agent        text,
  dock_verified_at  timestamptz,
  dock_verified_by  text
);
create index if not exists booking_waivers_booking_idx on public.booking_waivers (booking_id);

-- Live offerings + prices (one row, id = 'live'). Empty until an admin first publishes.
create table if not exists public.catalog (
  id          text primary key,
  offerings   jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  text
);

-- Operator suggestions waiting for admin approval
create table if not exists public.change_requests (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  requested_by       text not null,
  note               text,
  summary            jsonb not null default '[]'::jsonb,
  proposed_offerings jsonb not null,
  status             text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by        text,
  reviewed_at        timestamptz,
  review_note        text
);

alter table public.booking_waivers enable row level security;
alter table public.catalog         enable row level security;
alter table public.change_requests enable row level security;
grant select, insert, update, delete on table public.booking_waivers to service_role;
grant select, insert, update, delete on table public.catalog         to service_role;
grant select, insert, update, delete on table public.change_requests to service_role;

-- Private storage bucket for ID photos + signatures (max 5 MB, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('waivers', 'waivers', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = false;

-- ============================================================================
-- PARTNERS (AFFILIATE CODES) & COMMISSION PAYOUTS (safe to re-run)
-- ============================================================================
create table if not exists public.partners (
  code                text primary key check (code ~ '^[A-Z0-9-]{3,30}$'),
  created_at          timestamptz not null default now(),
  name                text not null,
  email               text,
  commission_percent  numeric(5,2) not null default 10 check (commission_percent >= 0 and commission_percent <= 50),
  payout_method       text,                     -- e.g. "ATH Móvil 787-555-0101" or "Zelle maria@example.com"
  active              boolean not null default true
);

create table if not exists public.partner_payouts (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  partner_code   text not null references public.partners(code),
  amount         numeric(10,2) not null,
  booking_count  integer not null,
  paid_by        text,
  reference      text                           -- e.g. ATH Móvil / Zelle / ACH confirmation number
);

alter table public.bookings add column if not exists partner_code       text;
alter table public.bookings add column if not exists commission_percent numeric(5,2);
alter table public.bookings add column if not exists commission_amount  numeric(10,2);
alter table public.bookings add column if not exists amount_refunded    numeric(10,2) not null default 0;
alter table public.bookings add column if not exists payout_id          uuid;
create index if not exists bookings_partner_idx on public.bookings (partner_code);

alter table public.partners        enable row level security;
alter table public.partner_payouts enable row level security;
grant select, insert, update, delete on table public.partners        to service_role;
grant select, insert, update, delete on table public.partner_payouts to service_role;

-- ============================================================================
-- CASH PAYMENTS (safe to re-run)
-- ============================================================================
alter table public.bookings add column if not exists payment_method    text not null default 'card';  -- 'card' | 'cash'
alter table public.bookings add column if not exists cash_collected_by text;
alter table public.bookings add column if not exists canceled_by       text;
alter table public.bookings alter column payment_intent_id drop not null;  -- cash bookings have no Stripe payment
alter table public.bookings drop constraint if exists bookings_payment_status_check;
alter table public.bookings add constraint bookings_payment_status_check
  check (payment_status in ('pending_payment','paid','cash_due','payment_failed','canceled','refunded'));

-- ============================================================================
-- BOOKING DETAILS FOR THE PORTAL (safe to re-run)
-- ============================================================================
alter table public.bookings add column if not exists booked_device   text;  -- e.g. "iPhone • Safari"
alter table public.bookings add column if not exists booked_location text;  -- e.g. "San Juan, PR" (no IP address is stored)
create index if not exists bookings_created_idx on public.bookings (created_at desc);
