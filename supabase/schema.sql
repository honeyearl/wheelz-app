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

-- ============================================================================
-- OPERATORS, PROMO CODES, CARTS, FLEET (safe to re-run)
-- ============================================================================

-- Companies that run some of the experiences. Their people sign in and see only their own bookings.
create table if not exists public.operators (
  code        text primary key check (code ~ '^[a-z0-9-]{2,30}$'),
  created_at  timestamptz not null default now(),
  name        text not null,
  emails      text[] not null default '{}',
  active      boolean not null default true
);
insert into public.operators (code, name) values ('moisty', 'Moisty'), ('mariah', 'Mariah') on conflict (code) do nothing;

-- Which operator(s) serve a booking. Empty = Wheelz only.
alter table public.bookings add column if not exists operator_codes text[] not null default '{}';
alter table public.change_requests add column if not exists operator_code text;

-- Promo codes. kind: percent (% off), amount ($ off the booking), hourly ($ off each rental hour)
create table if not exists public.promo_codes (
  code          text primary key check (code ~ '^[A-Z0-9-]{3,30}$'),
  created_at    timestamptz not null default now(),
  created_by    text,
  kind          text not null check (kind in ('percent','amount','hourly')),
  value         numeric(10,2) not null check (value > 0),
  expires_on    date,                          -- last day it works (Puerto Rico time); empty = no end
  max_uses      integer check (max_uses > 0),  -- empty = unlimited
  offering_ids  text[] not null default '{}',  -- empty = every experience
  guest_email   text,                          -- set on one-person codes from cart reminders
  active        boolean not null default true
);
alter table public.bookings add column if not exists promo_code      text;
alter table public.bookings add column if not exists discount_amount numeric(10,2) not null default 0;  -- already taken off base_subtotal
create index if not exists bookings_promo_idx on public.bookings (promo_code);

-- Cancellations: who asked, why
alter table public.bookings add column if not exists cancel_reason       text;
alter table public.bookings add column if not exists cancel_requested_by text;
alter table public.bookings add column if not exists cancel_requested_at timestamptz;
alter table public.bookings add column if not exists cancel_request_note text;

-- Abandoned carts: one reminder each, never to people who opted out
alter table public.bookings add column if not exists cart_reminder_sent_at timestamptz;
create table if not exists public.email_optouts (
  email       text primary key,
  created_at  timestamptz not null default now()
);

-- Scooters and their maintenance history
create table if not exists public.fleet (
  id               text primary key,             -- number on the scooter, e.g. C80-01
  created_at       timestamptz not null default now(),
  model            text not null default 'Segway C80',
  color            text,
  rear_seat        boolean not null default false,
  location         text,
  operator_code    text references public.operators(code),  -- who has it now; empty = Wheelz
  status           text not null default 'available' check (status in ('available','maintenance','retired')),
  plate            text,                          -- plate or serial number
  next_service_on  date,
  notes            text
);
create table if not exists public.fleet_log (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  scooter_id  text not null references public.fleet(id) on delete cascade,
  done_on     date not null,
  kind        text not null,
  note        text,
  cost        numeric(10,2) not null default 0,
  logged_by   text
);
create index if not exists fleet_log_scooter_idx on public.fleet_log (scooter_id, done_on desc);

alter table public.operators     enable row level security;
alter table public.promo_codes   enable row level security;
alter table public.email_optouts enable row level security;
alter table public.fleet         enable row level security;
alter table public.fleet_log     enable row level security;
grant select, insert, update, delete on table public.operators, public.promo_codes, public.email_optouts, public.fleet, public.fleet_log to service_role;

-- ============================================================================
-- RETURNS, DEPOSITS, QR CODES (safe to re-run)
-- ============================================================================
alter table public.bookings add column if not exists returned_at         timestamptz;
alter table public.bookings add column if not exists deposit_returned    numeric(10,2);  -- how much of the deposit went back
alter table public.bookings add column if not exists deposit_returned_at timestamptz;
alter table public.bookings add column if not exists deposit_returned_by text;
alter table public.bookings add column if not exists deposit_note        text;
alter table public.bookings add column if not exists source              text;           -- QR code that brought the guest
create index if not exists bookings_source_idx on public.bookings (source);

create table if not exists public.booking_returns (
  booking_id   text primary key references public.bookings(id) on delete cascade,
  created_at   timestamptz not null default now(),
  returned_by  text not null,
  scooters     jsonb not null default '[]'::jsonb,  -- [{ id, battery, damaged }]
  note         text,
  photo_paths  text[] not null default '{}'         -- files in the private "waivers" bucket
);

create table if not exists public.qr_codes (
  code        text primary key check (code ~ '^[a-z0-9-]{2,40}$'),
  created_at  timestamptz not null default now(),
  created_by  text,
  name        text not null,
  path        text not null default '/',
  active      boolean not null default true
);
create table if not exists public.qr_scans (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  code        text not null references public.qr_codes(code) on delete cascade
);
create index if not exists qr_scans_code_idx on public.qr_scans (code);

alter table public.booking_returns enable row level security;
alter table public.qr_codes        enable row level security;
alter table public.qr_scans        enable row level security;
grant select, insert, update, delete on table public.booking_returns, public.qr_codes, public.qr_scans to service_role;

-- ----------------------------------------------------------------------------
-- Pickup choice, new page addresses, and the Team tab
-- ----------------------------------------------------------------------------
alter table public.bookings add column if not exists pickup text;  -- location id the guest chose, when a ride has more than one

update public.qr_codes set path = '/'     where path = '/catano';
update public.qr_codes set path = '/srpr' where path in ('/loiza', '/old-san-juan');

-- Who can sign in. operator_code empty = Wheelz. Roles: admin (Wheelz only), operator, staff (Wheelz or an operator company).
create table if not exists public.team (
  email          text primary key check (email = lower(email)),
  created_at     timestamptz not null default now(),
  added_by       text,
  role           text not null check (role in ('admin', 'operator', 'staff')),
  operator_code  text references public.operators(code) on delete cascade,
  alerts         boolean not null default true,  -- booking emails on or off
  constraint team_admin_is_wheelz check (role <> 'admin' or operator_code is null)
);
-- Operators at Wheelz: the first version of this table only allowed operators inside an operator company
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.team'::regclass and contype = 'c' and conname <> 'team_admin_is_wheelz' and pg_get_constraintdef(oid) ilike '%operator_code%'
  loop
    execute format('alter table public.team drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.team'::regclass and conname = 'team_admin_is_wheelz') then
    alter table public.team add constraint team_admin_is_wheelz check (role <> 'admin' or operator_code is null);
  end if;
end $$;
alter table public.team enable row level security;
grant select, insert, update, delete on table public.team to service_role;

-- Operator emails move from the old list into the team
insert into public.team (email, role, operator_code)
  select distinct lower(e), 'operator', o.code from public.operators o, unnest(o.emails) e
  on conflict (email) do nothing;
update public.operators set emails = '{}' where emails <> '{}';

-- ----------------------------------------------------------------------------
-- Transfers in, operator shares, card fees
-- ----------------------------------------------------------------------------
alter table public.bookings add column if not exists transfer_from       text;           -- operator the guest first booked with
alter table public.bookings add column if not exists transfer_ref        text;           -- their order number
alter table public.bookings add column if not exists transfer_paid       numeric(10,2);  -- paid to that operator; total_amount is only what is collected here
alter table public.bookings add column if not exists stripe_fee          numeric(10,2);  -- what Stripe kept

-- share: the operator's % of their own sales (empty = none). fees_split: fees such as damage waivers are shared too.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'operators' and column_name = 'share') then
    alter table public.operators add column share numeric(5,2) check (share >= 0 and share <= 100);
    alter table public.operators add column fees_split boolean not null default false;
    update public.operators set share = 75 where code = 'mariah';
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Jump seat add-on and the rider forms (Agreement v1.5, Second Rider v1.1)
-- ----------------------------------------------------------------------------
alter table public.bookings add column if not exists jump_seats       integer not null default 0;  -- scooters booked with a jump seat (one second rider each)
alter table public.bookings add column if not exists jump_seat_total  numeric(10,2) default 0;     -- charged for them, before tax (part of base_subtotal)

alter table public.booking_waivers add column if not exists kind                    text not null default 'rider';  -- 'rider' | 'second_rider'
alter table public.booking_waivers add column if not exists form                    jsonb;                          -- date of birth, emergency contact, under 21, jump seat
alter table public.booking_waivers add column if not exists guardian_signature_path text;                           -- second rider under 21
alter table public.booking_waivers add column if not exists pdf_path                text;                           -- the filled, signed form
alter table public.booking_waivers alter column id_photo_path drop not null;                                        -- second riders show no ID
update storage.buckets set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] where id = 'waivers';

-- ----------------------------------------------------------------------------
-- One code, a different discount per experience
-- ----------------------------------------------------------------------------
-- [{ "offeringId": "...", "kind": "percent" | "amount" | "hourly", "value": 5 }]; these replace the code's main discount on that experience
alter table public.promo_codes add column if not exists offering_rules jsonb not null default '[]';

-- ----------------------------------------------------------------------------
-- Revenue report by money date
-- ----------------------------------------------------------------------------
alter table public.bookings add column if not exists refunded_at   timestamptz;    -- last time ride money went back, or the booking was canceled
alter table public.bookings add column if not exists card_received numeric(10,2);  -- what Stripe really took; less than total_amount = a deposit hold was released
create index if not exists bookings_paid_at_idx on public.bookings (paid_at);

-- ----------------------------------------------------------------------------
-- Late returns
-- ----------------------------------------------------------------------------
alter table public.bookings add column if not exists late    jsonb;        -- { minutes, billed, rate, charge, tax1, tax2, total, deposit, card, cash, intentId, by }
alter table public.bookings add column if not exists late_at timestamptz;  -- when the late charge was applied

-- ----------------------------------------------------------------------------
-- Offerings as data: waitlist sign-ups and offering photos
-- (an offering's listing fields are saved inside catalog.offerings; see shared/catalog.js.
--  Today's offerings and the two placeholders: supabase/migrations/20261229_02_offerings_backfill_seed.sql)
-- ----------------------------------------------------------------------------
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

-- Test bookings (marked by an admin in the portal): they stay on the list and are left out of reports,
-- the Collected tile, partner commissions and operator shares
alter table public.bookings add column if not exists is_test boolean not null default false;

notify pgrst, 'reload schema';
