-- ============================================================================
-- WHEELZ BECOMES AN OPERATOR COMPANY (safe to re-run)
-- ----------------------------------------------------------------------------
-- Descubre is the booking platform: people with no company see every company.
-- Wheelz is one company on it, like any other operator. This moves what is
-- Wheelz's into the company 'wheelz':
--   1. the company itself
--   2. its four offerings (the three scooter tours and the stand-alone rental)
--   3. the Cataño location
--   4. every booking of those offerings
--   5. its scooters
--   6. its people: everyone in the Team list with no company who is an operator or staff.
--      Admins stay with Descubre.
-- Everything else with no company (day passes, placeholders) stays with Descubre.
-- Prices, times, fees, taxes, statuses and addresses do not change.
-- ============================================================================

begin;

-- 1
insert into public.operators (code, name) values ('wheelz', 'Wheelz') on conflict (code) do nothing;

-- 2
update public.catalog c
set offerings = (
  select jsonb_agg(
    case
      when o->>'id' in ('tour-catano', 'tour-osj', 'tour-joint', 'rental-scooter') and coalesce(o->>'operatorCode', '') = ''
        then o || jsonb_build_object('operatorCode', 'wheelz', 'mode', case when o->>'mode' = 'track_only' then 'track_only' else 'book_only' end)
      else o
    end
    order by ord)
  from jsonb_array_elements(c.offerings) with ordinality as t(o, ord)
)
where c.id = 'live' and jsonb_typeof(c.offerings) = 'array' and jsonb_array_length(c.offerings) > 0;

-- 3
update public.catalog c
set offerings = (
  select jsonb_agg(case when l->>'id' = 'catano' and coalesce(l->>'operatorCode', '') = '' then l || jsonb_build_object('operatorCode', 'wheelz') else l end order by ord)
  from jsonb_array_elements(c.offerings) with ordinality as t(l, ord)
)
where c.id = 'locations' and jsonb_typeof(c.offerings) = 'array' and jsonb_array_length(c.offerings) > 0;

-- 4
update public.bookings
set operator_codes = array['wheelz']
where offering_id in ('tour-catano', 'tour-osj', 'tour-joint', 'rental-scooter') and operator_codes = '{}';

-- 5
update public.fleet set operator_code = 'wheelz' where operator_code is null;

-- 6
update public.team set operator_code = 'wheelz' where operator_code is null and role in ('operator', 'staff');

commit;
