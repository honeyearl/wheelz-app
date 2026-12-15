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
                             check (payment_status in ('pending_payment','paid','payment_failed','canceled','refunded')),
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
