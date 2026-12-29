-- ============================================================================
-- OFFERINGS AS DATA, step 2 of 2: today's offerings + two placeholders (safe to re-run)
-- ----------------------------------------------------------------------------
-- Run this AFTER the code that understands statuses is live. Before that, the
-- booking page would sell the two placeholders below as if they were on sale.
--
-- 1. Every offering already in the live catalog gets its own address (slug) and the
--    status 'bookable' written into the saved data. Nothing else about it changes:
--    prices, times, fees and who runs it stay exactly as they are.
-- 2. Two placeholder offerings are added: "Immersive Art Museum" (waitlist) and
--    "Jet ski tour" (draft). Their content is edited in Operator Portal > Offerings.
--
-- Does nothing when no catalog has been published yet (the app then uses its built-in defaults).
-- ============================================================================

-- 1. Address + status for what is already there. The address is the English title in lower case
--    with accents removed and everything else turned into hyphens (the same rule as slugify() in
--    shared/catalog.js); the offering's id is used if two titles would give the same address.
with live as (
  select o, ord,
         left(trim(both '-' from regexp_replace(lower(regexp_replace(normalize(o->>'titleEn', NFD), U&'[\0300-\036F]', '', 'g')), '[^a-z0-9]+', '-', 'g')), 60) as from_title
  from public.catalog c, jsonb_array_elements(c.offerings) with ordinality as t(o, ord)
  where c.id = 'live'
), named as (
  select o, ord,
         case
           when coalesce(o->>'slug', '') ~ '^[a-z0-9]+(-[a-z0-9]+)*$' then o->>'slug'
           when from_title = '' or from_title in ('plan', 'q', 'api', 'all', 'srpr', 'catano', 'loiza', 'old-san-juan', 'assets', 'forms')
                or count(*) over (partition by from_title) > 1 then o->>'id'
           else trim(both '-' from from_title)
         end as slug
  from live
)
update public.catalog c
set offerings = (
  select jsonb_agg(
           o || jsonb_build_object(
             'slug', slug,
             'status', case when o->>'status' in ('draft', 'waitlist', 'bookable', 'archived') then o->>'status' else 'bookable' end
           )
           order by ord)
  from named
)
where c.id = 'live'
  and jsonb_typeof(c.offerings) = 'array'
  and exists (
    select 1 from jsonb_array_elements(c.offerings) as o
    where coalesce(o->>'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
       or coalesce(o->>'status', '') not in ('draft', 'waitlist', 'bookable', 'archived')
  );

-- 2. The two placeholders, each added once (skipped when an offering with that id or address is already there)
update public.catalog c
set offerings = c.offerings || coalesce((
      select jsonb_agg(seed.o order by seed.n)
      from (
        values
        (1, '{
    "id": "immersive-art-museum", "type": "open_day_pass",
    "titleEn": "Immersive Art Museum", "titleEs": "Museo de Arte Inmersivo",
    "durationEn": "", "durationEs": "", "meetingPoint": "",
    "highlightEn": "An immersive art experience in Cataño. Opening soon.",
    "highlightEs": "Una experiencia de arte inmersivo en Cataño. Próximamente.",
    "badgeEn": "Museum", "badgeEs": "Museo", "tagPattern": "ART MUSEUM",
    "pricePerGuest": 0, "maxCapacityPerSlot": 20, "firstHourRate": 0, "hourlyRate": 0, "firstDayRate": 0, "additionalDayRate": 0, "maxFleetCount": 0,
    "locationId": "", "pickups": [], "operatorCode": "", "mode": "own", "taxable": true,
    "jumpSeatOn": false, "jumpSeatPrice": 10,
    "visualGradient": "linear-gradient(135deg, #4A154B 0%, #8E2A6B 55%, #F2A65A 100%)", "fees": [],
    "slug": "immersive-art-museum", "status": "waitlist", "category": "", "sortOrder": 0, "featured": false,
    "descEn": "", "descEs": "", "heroImage": "", "gallery": [], "pricingModel": "per_person",
    "minAge": 0, "maxWeightLb": 0, "restrictionsEn": "", "restrictionsEs": "", "mapUrl": "", "vendorName": "",
    "days": [], "blackoutDates": [], "waiverTemplate": "", "shipRule": { "on": false, "bufferMinutes": 0 }
  }'::jsonb),
        (2, '{
    "id": "jet-ski-tour", "type": "fixed_slot_activity",
    "titleEn": "Jet ski tour", "titleEs": "Tour en jet ski",
    "durationEn": "", "durationEs": "", "meetingPoint": "",
    "highlightEn": "A guided jet ski ride on the bay. Details to come.",
    "highlightEs": "Un recorrido guiado en jet ski por la bahía. Detalles próximamente.",
    "badgeEn": "Jet ski", "badgeEs": "Jet ski", "tagPattern": "JET SKI",
    "pricePerGuest": 0, "maxCapacityPerSlot": 6, "firstHourRate": 0, "hourlyRate": 0, "firstDayRate": 0, "additionalDayRate": 0, "maxFleetCount": 0,
    "times": ["10:00 AM", "1:00 PM"],
    "locationId": "", "pickups": [], "operatorCode": "", "mode": "own", "taxable": true,
    "jumpSeatOn": false, "jumpSeatPrice": 10,
    "visualGradient": "linear-gradient(135deg, #0B3954 0%, #087E8B 55%, #BFD7EA 100%)", "fees": [],
    "slug": "jet-ski-tour", "status": "draft", "category": "", "sortOrder": 0, "featured": false,
    "descEn": "", "descEs": "", "heroImage": "", "gallery": [], "pricingModel": "per_person",
    "minAge": 0, "maxWeightLb": 0, "restrictionsEn": "", "restrictionsEs": "", "mapUrl": "", "vendorName": "",
    "days": [], "blackoutDates": [], "waiverTemplate": "", "shipRule": { "on": false, "bufferMinutes": 0 }
  }'::jsonb)
      ) as seed(n, o)
      where not exists (
        select 1 from jsonb_array_elements(c.offerings) as x
        where x->>'id' = seed.o->>'id' or x->>'slug' = seed.o->>'slug'
      )
    ), '[]'::jsonb)
where c.id = 'live'
  and jsonb_typeof(c.offerings) = 'array'
  and jsonb_array_length(c.offerings) > 0;
