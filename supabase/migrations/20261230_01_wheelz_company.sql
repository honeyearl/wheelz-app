-- ============================================================================
-- DESCUBRE IS THE PLATFORM; EVERY OFFERING GETS ITS OPERATOR (safe to re-run)
-- ----------------------------------------------------------------------------
-- People with no company see every company: those are the Descubre admins.
-- Wheelz is one company on the platform, like any other operator.
--   1. the companies: Wheelz, Figatta and Skool are new; Mariah and Moisty exist
--   2. who runs each offering:
--        Wheelz   Cataño Waterfront Guided Scooter Tour, Stand-Alone Scooter Rental
--        Mariah   Old San Juan Historic Guided Scooter Tour (OSJ Scooter Rental is hers already)
--        Moisty   Jet ski tour
--        Figatta  Pizza Experience
--        Skool    Immersive Art Museum, Sip & Draw
--      The two-town tour keeps no company: its guests belong to both companies that run
--      its two halves (Wheelz and Mariah). Day passes with no company stay with Descubre.
--   3. the Cataño location goes to Wheelz (Old San Juan and Loíza are Mariah's already)
--   4. every booking of those offerings follows its offering
--   5. the scooters with no company go to Wheelz
--   6. Wheelz's people: everyone in the Team list with no company who is an operator or staff.
--      Admins and Kresch PR addresses stay with Descubre.
-- Prices, times, fees, taxes, statuses and addresses do not change.
-- ============================================================================

begin;

-- 1
insert into public.operators (code, name) values ('wheelz', 'Wheelz'), ('figatta', 'Figatta'), ('skool', 'Skool') on conflict (code) do nothing;

-- 2
with runs (id, code) as (
  values ('tour-catano', 'wheelz'), ('rental-scooter', 'wheelz'), ('tour-osj', 'mariah'), ('jet-ski-tour', 'moisty'),
         ('pizza-experience', 'figatta'), ('immersive-art-museum', 'skool'), ('sip-draw', 'skool')
)
update public.catalog c
set offerings = (
  select jsonb_agg(
    case
      when r.code is not null and coalesce(o->>'operatorCode', '') = ''
        then o || jsonb_build_object('operatorCode', r.code, 'mode', case when o->>'mode' = 'track_only' then 'track_only' else 'book_only' end)
      else o
    end
    order by ord)
  from jsonb_array_elements(c.offerings) with ordinality as t(o, ord)
  left join runs r on r.id = o->>'id'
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
with runs (id, codes) as (
  values ('tour-catano', array['wheelz']), ('rental-scooter', array['wheelz']), ('tour-osj', array['mariah']), ('tour-joint', array['wheelz', 'mariah']),
         ('jet-ski-tour', array['moisty']), ('pizza-experience', array['figatta']), ('immersive-art-museum', array['skool']), ('sip-draw', array['skool'])
)
update public.bookings b set operator_codes = r.codes from runs r where b.offering_id = r.id and b.operator_codes = '{}';

-- 5
update public.fleet set operator_code = 'wheelz' where operator_code is null;

-- 6
update public.team set operator_code = 'wheelz' where operator_code is null and role in ('operator', 'staff') and email not like '%@kreschpr.com';

commit;
