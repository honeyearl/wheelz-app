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

create index if not exists bookings_slot_idx on public.bookings (offering_id, booking_date, booking_time);
create index if not exists bookings_status_idx on public.bookings (payment_status, created_at);

-- Lock the table: only the server (service role key) can read/write.
-- No public policies = the browser/anon key cannot see customer data.
alter table public.bookings enable row level security;
