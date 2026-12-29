-- ============================================================================
-- OFFERINGS AS DATA, step 2 of 2: today's offerings + two placeholders (safe to re-run)
-- ----------------------------------------------------------------------------
-- Run this AFTER the code that understands statuses is live. Before that, the
-- booking page would sell the two placeholders below as if they were on sale.
--
-- 1. Every offering already in the live catalog gets its own address (slug) and the
--    status 'bookable' written into the saved data, plus what the homepage needs to show
--    it: a category (rentals: Experiences, tours: Tours, day passes: none, which keeps
--    them off the homepage), a sort order that keeps today's order, and for the scooter
--    offerings the scooter photo the homepage already uses. Nothing else about it
--    changes: prices, times, fees and who runs it stay exactly as they are.
-- 2. Four placeholder offerings are added with the text and photos the homepage shows
--    today: "Immersive Art Museum", "Sip & Draw", "Pizza Experience" (waitlist) and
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
           -- Homepage fields, each written only when the offering has never had one
           || case when o ? 'category' then '{}'::jsonb else jsonb_build_object('category',
                case o->>'type' when 'duration_rental' then 'exp' when 'fixed_slot_activity' then 'tours' when 'multi_leg_bundle' then 'tours' else '' end) end
           || case when o ? 'sortOrder' then '{}'::jsonb else jsonb_build_object('sortOrder', (ord * 10)::int) end
           || case when o ? 'heroImage' or o->>'titleEn' !~* 'scooter' then '{}'::jsonb
                   else jsonb_build_object('heroImage', 'https://descubrecatano.com/img/ai-scooters-900.jpg') end
           order by ord)
  from named
)
where c.id = 'live'
  and jsonb_typeof(c.offerings) = 'array'
  and exists (
    select 1 from jsonb_array_elements(c.offerings) as o
    where coalesce(o->>'slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
       or coalesce(o->>'status', '') not in ('draft', 'waitlist', 'bookable', 'archived')
       or not (o ? 'category')
  );

-- 2. The four placeholders, each added once (skipped when an offering with that id or address is already there)
update public.catalog c
set offerings = c.offerings || coalesce((
      select jsonb_agg(seed.o order by seed.n)
      from (
        values
        (1, '{
    "id": "immersive-art-museum", "type": "open_day_pass",
    "titleEn": "Immersive Art Museum", "titleEs": "Museo de Arte Inmersivo",
    "durationEn": "", "durationEs": "", "meetingPoint": "Cataño",
    "highlightEn": "Rooms of light, sound and color inspired by the bay, made with local artists.",
    "highlightEs": "Salas de luz, sonido y color inspiradas en la bahía, creadas con artistas locales.",
    "badgeEn": "Museum", "badgeEs": "Museo", "tagPattern": "ART MUSEUM",
    "pricePerGuest": 0, "maxCapacityPerSlot": 20, "firstHourRate": 0, "hourlyRate": 0, "firstDayRate": 0, "additionalDayRate": 0, "maxFleetCount": 0,
    "locationId": "", "pickups": [], "operatorCode": "", "mode": "own", "taxable": true,
    "jumpSeatOn": false, "jumpSeatPrice": 10,
    "visualGradient": "linear-gradient(135deg, #4A154B 0%, #8E2A6B 55%, #F2A65A 100%)", "fees": [],
    "slug": "immersive-art-museum", "status": "waitlist", "category": "exp", "sortOrder": 70, "featured": false,
    "descEn": "", "descEs": "", "heroImage": "https://descubrecatano.com/img/ai-artnight-900.jpg", "gallery": [], "pricingModel": "per_person",
    "minAge": 0, "maxWeightLb": 0, "restrictionsEn": "", "restrictionsEs": "", "mapUrl": "", "vendorName": "",
    "days": [], "blackoutDates": [], "waiverTemplate": "", "shipRule": { "on": false, "bufferMinutes": 0 }
  }'::jsonb),
        (2, '{
    "id": "sip-draw", "type": "fixed_slot_activity",
    "titleEn": "Sip & Draw", "titleEs": "Sip & Draw",
    "durationEn": "", "durationEs": "", "meetingPoint": "Cataño",
    "highlightEn": "A relaxed drawing class by the bay, with a drink to sip while you create.",
    "highlightEs": "Una clase de dibujo relajada junto a la bahía, con un trago para disfrutar mientras creas.",
    "badgeEn": "Art class", "badgeEs": "Clase de arte", "tagPattern": "SIP & DRAW",
    "pricePerGuest": 0, "maxCapacityPerSlot": 12, "firstHourRate": 0, "hourlyRate": 0, "firstDayRate": 0, "additionalDayRate": 0, "maxFleetCount": 0,
    "times": ["10:00 AM", "1:00 PM"],
    "locationId": "", "pickups": [], "operatorCode": "", "mode": "own", "taxable": true,
    "jumpSeatOn": false, "jumpSeatPrice": 10,
    "visualGradient": "linear-gradient(135deg, #5B2A86 0%, #C2477F 55%, #F7B267 100%)", "fees": [],
    "slug": "sip-draw", "status": "waitlist", "category": "exp", "sortOrder": 80, "featured": false,
    "descEn": "", "descEs": "", "heroImage": "https://descubrecatano.com/img/sipdraw-night-900.jpg", "gallery": [], "pricingModel": "per_person",
    "minAge": 0, "maxWeightLb": 0, "restrictionsEn": "", "restrictionsEs": "", "mapUrl": "", "vendorName": "",
    "days": [], "blackoutDates": [], "waiverTemplate": "", "shipRule": { "on": false, "bufferMinutes": 0 }
  }'::jsonb),
        (3, '{
    "id": "pizza-experience", "type": "fixed_slot_activity",
    "titleEn": "Pizza Experience", "titleEs": "Experiencia de Pizza",
    "durationEn": "", "durationEs": "", "meetingPoint": "Cataño",
    "highlightEn": "Make your own pizza with your group, then eat and share. From $760 for up to 8 people.",
    "highlightEs": "Haz tu propia pizza con tu grupo y luego come y comparte. Desde $760 para hasta 8 personas.",
    "badgeEn": "Food experience", "badgeEs": "Experiencia gastronómica", "tagPattern": "PIZZA",
    "pricePerGuest": 0, "maxCapacityPerSlot": 8, "firstHourRate": 0, "hourlyRate": 0, "firstDayRate": 0, "additionalDayRate": 0, "maxFleetCount": 0,
    "times": ["10:00 AM", "1:00 PM"],
    "locationId": "", "pickups": [], "operatorCode": "", "mode": "own", "taxable": true,
    "jumpSeatOn": false, "jumpSeatPrice": 10,
    "visualGradient": "linear-gradient(135deg, #7A1F1F 0%, #D9532B 55%, #F6C453 100%)", "fees": [],
    "slug": "pizza-experience", "status": "waitlist", "category": "exp", "sortOrder": 90, "featured": false,
    "descEn": "", "descEs": "", "heroImage": "https://descubrecatano.com/img/pizza-sunset-900.jpg", "gallery": [], "pricingModel": "per_group",
    "minAge": 0, "maxWeightLb": 0, "restrictionsEn": "", "restrictionsEs": "", "mapUrl": "", "vendorName": "",
    "days": [0, 3, 4, 5, 6], "blackoutDates": [], "waiverTemplate": "", "shipRule": { "on": false, "bufferMinutes": 0 }
  }'::jsonb),
        (4, '{
    "id": "jet-ski-tour", "type": "fixed_slot_activity",
    "titleEn": "Jet ski tour", "titleEs": "Tour en jet ski",
    "durationEn": "90 minutes", "durationEs": "90 minutos", "meetingPoint": "Cataño ferry terminal",
    "highlightEn": "Ride San Juan Bay with El Morro in front of you. Take the ferry, we meet you in Cataño.",
    "highlightEs": "Recorre la Bahía de San Juan con El Morro de frente. Toma la lancha y te esperamos en Cataño.",
    "badgeEn": "Jet ski", "badgeEs": "Jet ski", "tagPattern": "JET SKI",
    "pricePerGuest": 0, "maxCapacityPerSlot": 6, "firstHourRate": 0, "hourlyRate": 0, "firstDayRate": 0, "additionalDayRate": 0, "maxFleetCount": 0,
    "times": ["10:00 AM", "1:00 PM"],
    "locationId": "", "pickups": [], "operatorCode": "", "mode": "own", "taxable": true,
    "jumpSeatOn": false, "jumpSeatPrice": 10,
    "visualGradient": "linear-gradient(135deg, #0B3954 0%, #087E8B 55%, #BFD7EA 100%)", "fees": [],
    "slug": "jet-ski-tour", "status": "draft", "category": "exp", "sortOrder": 5, "featured": false,
    "descEn": "", "descEs": "", "heroImage": "https://descubrecatano.com/img/ai-jetski-900.jpg", "gallery": [], "pricingModel": "per_person",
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
