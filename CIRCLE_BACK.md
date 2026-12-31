# Circle back

Everything deferred, simplified or assumed in the booking app while adding offerings as data, deep links and the homepage catalog.

## Risks

- **Hobby plan risk.** The app launches on the Vercel Hobby plan on purpose. Vercel's Terms of Service (section 4, https://vercel.com/legal/terms) limit Hobby to personal or non-commercial use, which a paid booking app is not; Vercel can also pause a Hobby team that goes over its included usage (https://vercel.com/docs/limits/fair-use-guidelines). Scheduled jobs on Hobby run inside a timing window, not at an exact minute, and are capped per team per month; the 15-minute job (`/api/cron`) uses about 2,900 runs a month of a 5,000 team-wide allowance, and other projects in the team count against the same allowance. **Trigger to move to Pro:** the first paid booking from a real customer, any pause or warning from Vercel, a second scheduled job in the team, or reminders arriving late enough to matter.
- **One database.** Preview deployments have no settings and are behind Vercel sign-in, so nothing that needs the API can be tested before a merge. Automated tests cover the logic; live checks happen on production after merge.

## Assumptions

- **Offerings stay in the JSON catalog** (`catalog` table, row `live`). The new listing fields were added to each offering instead of moving to one database row per offering, so pricing, publishing and change requests work as before.
- **"Rental" and "session" are derived from the existing type:** `duration_rental` is a rental; every other type is a session.
- **Status.** An offering without a status is `bookable`, which is how every offering behaved before statuses existed.
- **Slug.** An offering without a slug gets one from its English title. Addresses the app already uses (`plan`, `q`, `srpr`, `all`, …) cannot be taken.
- **Pricing model `per_group`** is stored and shown, but the checkout still prices per person or per unit. Charging a flat group price is a payment-logic change and needs approval first.
- **New offerings start as Draft.** Before this change, a new offering went on sale as soon as it was published. The Offerings list shows the status next to the type whenever an offering is not on sale.
- **Deep links.** `/<slug>` shows only that experience, with its own title and description in place of the scooter headline. An unknown, draft, waitlist or archived address shows the full list.
- **`/plan` is a shortlist.** It shows the saved experiences under the usual headline; the guest books one at a time, the booked one leaves the plan, there are no remove buttons, the `dc_plan` cookie lasts 30 days.
- **Photos.** Only admins and operators can upload. Photos are public files in the `offerings` storage bucket, shrunk to 1600 px in the browser, and are not deleted when taken off an offering.
- **Checkout guard.** The server refuses to price an offering that is not bookable (draft, waitlist, archived), which also keeps it out of the operator transfer picker. An offering without a status counts as bookable, so the existing scooter prices are unchanged (covered by a test).
- **Who may read the catalog.** `/api/catalog` plus `/api/interest` answer browsers on `https://descubrecatano.com`, `https://www.descubrecatano.com` or a developer machine (localhost). Homepage preview addresses (`*.workers.dev`) are refused, so a preview shows its bundled snapshot.
- **Waitlist sign-ups.** Saved in the `interest` table (row-level security on, no public policies, server key only). One address may send 5 sign-ups in 10 minutes; only a fingerprint of the address is stored. No email is sent to the guest or to the team.
- **Partner name is public.** It is shown to guests as "Operated by".
- **What shows on the homepage.** Only an offering with a **Category** gets a homepage card; "None" keeps it on the booking app only. The data migration gives today's rentals "Experiences", today's tours "Tours", day passes none (so the market pass stays off the homepage). One category per offering.
- **Seeded homepage content.** Immersive Art Museum, Sip & Draw, Pizza Experience (waitlist) plus Jet ski tour (draft, hidden until published) carry the text and photo addresses of the current homepage. The scooter offerings point at the homepage's scooter photo. Those photo addresses live on `descubrecatano.com`, so they break if the homepage ever drops the files.
- **Location pages.** An offering is listed on a location page only when an admin picks that location under "Scooters from". Without it, guests find it at its own address or at `/all`.
- **Descubre is the platform; each offering has its operator (2026-12-30).** People with no company see every company. `supabase/migrations/20261230_01_wheelz_company.sql` adds the companies Wheelz, Figatta, Skool (Mariah, Moisty exist) then assigns: Wheelz the Cataño tour, the stand-alone rental, the Cataño location; Mariah the Old San Juan tour; Moisty the jet ski tour; Figatta the pizza experience; Skool the museum plus Sip & Draw. Bookings follow their offering.
  - Assumed, to confirm with the owner: the Old San Juan guided tour is Mariah's (her 75% share then applies to its sales); the two-town tour keeps no company, so both Wheelz and Mariah see its guests, only admins edit it, no share is computed for it; EL SANSE MERCADO DEL MALECON stays with Descubre; the four operator or staff people with no company go to Wheelz, while Kresch PR addresses stay with Descubre.
  - What changes for Wheelz people: they no longer see other companies' offerings, bookings, reports or booking alerts; partner codes on bookings are hidden from them; requests from Wheelz staff go to Wheelz operators first (admins only when no Wheelz operator takes request emails); they get the "Transfer in" button.
  - Transfers: an operator can move a guest to its own offerings or to Descubre's, so another company can no longer move a guest onto a Wheelz ride.
  - Not changed: prices, taxes, fees, payments, waivers, guest emails, both public lists. Wheelz, Moisty, Figatta, Skool have no share set, so no payout line appears for them. Figatta, Skool, Moisty have no people yet.
  - Branding: the back office shows the Descubre Cataño logo, "Descubre back-office", a Descubre footer. Not done: the customer pages, the browser tab title plus every email still say Wheelz. Reports show the company code (`wheelz`), not its name. An unpublished draft saved in a browser before the move still holds the old owner; publishing it would undo the move for those offerings.
  - Next, not built: clone Mariah's scooterrentalpr.com products into her company; operator storefronts; an admin "view as operator" switch.
- **Operator logo in the back office (2026-12-30).** A company person sees the Descubre logo × their company's logo, "<company> back-office · powered by Descubre", a matching footer. A company with no logo shows its name. Admins see Descubre only. `supabase/migrations/20261230_02_operator_logo.sql` adds `operators.logo_url` then sets Wheelz to `/wheelz-logo.svg`. Admins add or remove a logo on the Team tab (Logo button); it is stored with the offering photos.
  - Assumed: only admins change a logo, operators cannot yet. A logo is shown on the yellow header as uploaded, so a PNG with a see-through background looks best; nothing checks its colors or shape. The sign-in page stays Descubre only, since the company is unknown before sign-in.
- **Draft offerings cloned from three operators' sites (2026-12-30).** 27 offerings were added to the live catalog as hidden drafts (status `draft`, mode "We book, operator serves"): 8 for Mariah from scooterrentalpr.com, 16 for Moisty from adventurespuertorico.com plus its public FareHarbor listing, 3 workshops for Figatta from figatta.com. Customers see none of them until someone sets a status. Built with `sanitizeOfferings`; the ten existing offerings were left byte for byte.
  - Read from the sites: names, prices, deposits, durations, minimum ages, descriptions, the Jeep fees, Figatta's address.
  - Assumed, to confirm with each operator before publishing: every departure time for Moisty's tours (10:00 AM, 5:30 PM, 6:30 PM, 7:30 PM are placeholders); 6 seats per Moisty tour; 8 seats per Figatta workshop; Figatta workshops set to Saturdays 10:00 AM, while the site sells specific dates; Mariah's pick-up place is Loíza except the Baja Bandit (the site states it only for the Jeep and the Baja Bandit); the Jeep, both mobility scooters price each day at the day price; the Electric Bike 24-hour price equals its 9am-7pm price.
  - Conflicts on the sites, the draft uses the first figure: Mobility Scooter $45 store price vs "$40 per day" in its text; Water Scooter $15 store price vs "$10/Hour" in its text; Red Rocket 1 hour $39 in its text vs $45 store price; Figatta pizza workshops $199 regular ($175 early bird to January 10) vs $150 on the workshops page; sourdough $195 vs $150.
  - Not representable yet: a fixed-length rental with no 24-hour price (Moisty's snorkel gear, cruising bike are stored as one flat price with the length in text only); Single Kayak 2 hours for $50 (stored as $30 per hour); sessions on specific dates; a unit count per item (every rental at a location shares that location's scooter count, so the drafts have no location, a count of 0, hence cannot be booked until a count is set).
  - Photos: 7 of Mariah's 8 (not the Electric Bike) plus Figatta's 3 point at the operators' own sites, so they break if those sites change. Moisty's have none. Upload real copies before publishing.
  - Left out: Mariah's Segway C80 (already on sale as "OSJ Scooter Rental"), her Slingshot (sold on another site); Moisty's jet ski (the existing draft is untouched, the site says from $99), camps, birthdays, memberships, gift cards; Figatta's gift certificate plus the private Pizza Experience (already on the waitlist).
- **Storefront (2026-12-30).** `book.descubrecatano.com/` is the marketplace: the cards the homepage list holds, each under its operator's name, with All / Tours / Rentals / Experiences filters. Each operator has a page at `/<page>`: `/wheelz`, `/figatta`, `/skool`, `/vip` (Moisty, empty for now, reads "Opening soon"). Mariah's page is `/srpr`, which stays her existing booking page, now under her name instead of the Wheelz logo. A card's Book button opens the offering's own address; a waitlist card takes an email into the same list the homepage uses (`src` "book"). An offering's own page shows its operator's logo or name in the header.
  - `supabase/migrations/20261230_03_operator_page.sql` adds `operators.page` (empty = the operator's code) then sets Mariah to `srpr`, Moisty to `vip`. Until it runs, the pages answer at `/mariah`, `/moisty`. There is no screen to change a page address yet. Publishing refuses an offering whose address is an operator's page.
  - Owner decisions (2026-12-30): no `/mariah`; `/vip` for Moisty even while empty; the old combined Cataño page gets no address; the two-town tour plus EL SANSE MERCADO DEL MALECON stay labelled "Descubre Cataño".
  - Marketplace switch: admins get a "Marketplace" filter on the Offerings tab listing every card on sale or on a waitlist in order, with up / down arrows plus an on / off switch each; changes go live with Publish like any other edit. Off = left out of the marketplace only; the card stays at its own address, on its operator's page, on the homepage list. The order is the offering's existing sort order, so it is the homepage's order too; moving a card renumbers the listed cards 10, 20, 30…. Operators cannot use the switch (the server keeps the admin's setting), though they can still type a sort order for their own offerings on the Homepage tab.
  - By operator (2026-12-30): admins get a "By operator" toggle on the Offerings list; on = the same rows grouped under each operator's name, names A to Z, with a count. Simplified: the choice is not remembered between visits; an offering with no operator (or one whose operator is missing from the Team list) sits under "Descubre Cataño"; no control in the Marketplace view (its order is the storefront's) and none for company operators (they see only their own).
  - Homepage switch (2026-12-30): the Marketplace list has two switches per card, "Home" (descubrecatano.com) plus "Market" (the list at `/`), set apart from each other; admins only, live with Publish. Off the homepage = left out of `/api/catalog` (the homepage follows within its one-minute cache); category, status, the offering's own address plus its operator page are untouched. Assumed (confirmed by the owner): a card needs a category to sit on the homepage, so switching "Home" on for one without any files it under Experiences. Simplified: the order stays one shared sort order for both places; the homepage's saved fallback copy (used only when the feed cannot be read) still holds whatever cards it was built with.
  - Changed on purpose: the root address used to open the Wheelz Cataño booking page. That page still opens for every link made for it: emails (`?waiver`, `?resume`, `?checkin`), payment returns (`?booking`), saved plans (`?plan`), partner links (`?ref`), printed QR signs (`?qr`). The homepage's plain "Book" buttons (`/?src=home`, no offering) now land on the marketplace. `/all`, `/plan`, each offering's address are unchanged.
  - Changed on purpose: `/api/catalog?live=1` now also returns `cards` plus `operators` (code, name, logo, page of every active operator). Which operator runs an offering was internal before; customers already saw "Operated by".
  - Assumed: any unknown address opens the marketplace, including the address of an offering that is not on sale (waitlist, draft, archived); before, those opened the Cataño booking page. Tours = category Tours; Rentals = rental type; everything else = Experiences.
  - To check: customers read each operator's name as stored. Production holds "Mariah" plus "Moisty", not the business names, with no screen to rename an operator yet.
  - Simplified: no operator tagline or description (no such field); a Wheelz page keeps the Wheelz header as it was. The browser tab title still says Wheelz.

## Simplified

- **Stored and shown, not enforced:** days it runs, closed dates, the back-to-ship rule, the waiver template reference, per-group pricing. Checkout does not block a closed date or a day off; every booking uses the current rider agreement; the card price reads "/ guest" even when the price is per group.
- **Rental wording says "scooters"** (count label, per-unit price, sold-out message) for every rental, whatever is rented.
- **Multi-Leg Bundle** is wired to the two existing scooter tours. It is not a generic bundle.
- **Changing an address breaks old links.** There is no redirect from a previous address.
- **Homepage card preview** in the offering form is an approximation of the homepage card, not the homepage's own code.
- **Offerings side panel (2026-12-30).** Differences from the approved mock-up:
  - Four statuses (Draft, Waitlist, Bookable, Archived). The mock-up's "Paused" does not exist in the app; adding it would change booking behavior.
  - The preview sits beside the form only on windows 1280px or wider. Below that it is at the bottom of the Homepage tab.
  - On a desktop the whole portal column narrows while the panel is open, so the list stays visible beside it. On a phone the panel covers the screen.
  - The mini homepage shows this offering's real card in its place; its neighbours are grey placeholders, at most four slots. The place ("Card 2 of 8") uses the homepage's rule: a category, status Bookable or Waitlist, ascending sort order.
  - The red outline marks simple fields. Grouped editors (rental rates, start times, fees, admin service settings) show only the red dot on their tab.
  - One EN/ES switch state is shared by every two-language field and the preview.
  - The tab last used stays selected when another row is clicked. A new offering always opens on Basics.
  - The list shows a status pill on every row; a price of 0 shows as a dash.
  - No setting or stored data changed: the panel edits the same draft, with the same publish, discard and approval calls as the old form.
  - The portal of a company operator holds only that company's offerings, so its preview reads the other homepage cards from the public list (`/api/catalog`, up to a minute old). If that list cannot be read the preview says "On homepage" with no card number.
  - A company operator's portal holds only that company's offerings, so its preview reads the other homepage cards from the public list (`/api/catalog`, up to a minute old). If that list cannot be read the preview says "On homepage" with no card number.
- **Public catalog on a database failure** answers 503 with no cached copy; the homepage must fall back to its bundled snapshot.
- **Operator screens still in the public bundle:** the parts inside `src/App.jsx`, plus `Manifests.jsx` and the waiver review window. The separately loaded parts cut the main file from 731 kB to 448 kB (gzip 204 kB to 134 kB), both measured from builds with the same stand-in settings.
- **Analytics.** Custom events (`booking_start`, `booking_completed`) need Vercel Pro; on Hobby only page views are recorded. A booking finished after a bank verification redirect is not counted by the browser event. A page view loses `?src=` when the app strips a waiver or resume link from the address.

## Deferred

- Move the operator console to its own subdomain with hardened sign-in.
- Confirmation emails for waitlist sign-ups, and "now bookable" notifications when an offering opens.
- Replace placeholder content and AI images (the seeded Immersive Art Museum, Sip & Draw, Pizza Experience, Jet ski tour and the scooter photo). Pizza Experience is seeded at price 0 with the "From $760 for up to 8 people" line only in its text; set the real price before making it bookable.
- Observability and alerting on `/api/catalog`, `/api/interest` and the booking functions.
- Full bilingual coverage of every new field and screen.
- Partner and vendor ticketing, payouts and commission for non-scooter offerings.
- Bundles, group discounts, seasonal pricing and blackout calendars beyond the simple blackout-date list.
- Per-offering waiver templates and age-gate rules beyond the stored reference and minimum age.
- Exact wording of the ship-time guarantee. Owner decision (2026-12-29): launch with the placeholder line; the final text is still to be supplied. It lives in one constant, `SHIP_RULE_WORDING` in `shared/catalog.js`, and shows only on offerings with "Back to your ship" switched on (none today).
- Enforcing days, closed dates and the back-to-ship buffer at checkout.
- A name for what a rental rents (unit wording), so non-scooter rentals read correctly.
- Redirects from an offering's previous address.
- Cleaning up photos no longer used by any offering.
- Switching Vercel Web Analytics on in the dashboard at merge time (the code is in place; nothing is recorded until then).

## Operator and Descubre branding in emails (2026-12-30)

- Every email header carries the Descubre logo beside the operator's. Each logo opens its own page: the operator's page on the booking site, descubrecatano.com for Descubre.
- Guest emails about a booking (confirmation, waivers complete, cash receipt, cancellation and refund, cart reminder) carry the operator serving it: its name in the subject, heading and footer, its logo in the header. An operator with no logo on file shows its name as text.
- A booking shared by two operators, or with none recorded, goes out as Wheelz. Staff alerts and sign-in emails keep the Wheelz header.
- A logo saved as SVG is not shown in emails (email apps do not show SVG); the name is shown instead.
- Body sentences were left as written for scooters ("Want to ride another day?").
- Checked as rendered samples in one browser only. Not checked in Gmail, Outlook, Apple Mail, or as a real sent email. An operator's uploaded logo in an email has not been seen yet, since no other operator has one.

## Operator links on the Offerings list (2026-12-31)

- In "By operator", each operator's name opens its page on the storefront in a new tab. The "Descubre Cataño" group (offerings with no operator) opens the marketplace.
- An operator's page shows only what is on sale or on a waitlist; drafts are seen only in the back office.
- The local rehearsal has no saved page address for Scooter Rental PR, so its /srpr link was checked on production only after merge.
- Admins see each offering's operator on its row, plus a Sort menu (Operator, Name, Status). The choice is not remembered between visits. Company operators see neither, since every row is theirs.
- Offerings with no operator read "Descubre Cataño" on the row.

## Operator and Descubre logos on booking pages (2026-12-31)

- Booking pages and operator pages show the operator's logo, a "×", then the Descubre logo, as in the emails. Each opens its own page: the operator's page on the booking site, descubrecatano.com for Descubre.
- An operator with no logo on file shows its name as text. A page with no single operator shows Wheelz.
- The words "by descubre cataño" and the Wheelz address line left the header; both remain in the footer.
- The marketplace home page and the back office keep their headers.
- Checked as screenshots at 1300 and 390 wide in one browser. Not checked in Safari or Firefox.

## Storefront redesign: marketplace and operator pages (2026-12-31)

- The marketplace home page, each operator's page, plus an operator's locations page (/srpr) open on a full-screen photograph with the name set as large as the page allows, one sentence, one button. They close on the name again over a wave field drawn from that name.
- The photographs are Descubre's own, loaded from descubrecatano.com/img. A page that sells in Old San Juan or Loíza gets the San Juan set; every other page gets the Cataño set. An operator's page leads with its own offering pictures.
- Offerings read as a list (picture, name, description, details, button, price) in place of the card grid.
- On /srpr the headline "Ride the bayfront & cobblestone streets on a Segway C80 e-moped." and the line above it no longer show; the operator's name is the headline. The sentence under it is unchanged.
- The booking steps (experience, date, time, guests, checkout) were not restyled.
- Operators have no tagline field, so an operator's page shows its name with the button only.
- The button on an operator's page reads "Book" when something is on sale, "Join waitlist" when everything listed is on a waitlist. A page with nothing listed (VIP Adventures PR today) shows no button.
- Single-offering pages, /all, /plan, checkout, resume links, the back office: unchanged (compared as screenshots at 1300 and 390 wide).
- No video. Motion is a slow crossfade between photographs, the name rising on arrival, parts arriving on scroll, the wave field; all of it stops under the reduced-motion setting.
- Checked in one browser (Brave) on a local build against a saved copy of the live catalog. Not checked in Safari or Firefox, on a real phone, or on production.

## Operator tagline (2026-12-31)

- Optional. On Team, admins have two boxes per operator: "Tagline" and "Tagline (ES)", up to 120 characters each. Empty Spanish = the English one.
- Where it shows: under the operator's name at the top of its page. With no tagline an operator page shows no line, and /srpr keeps the sentence it had.
- Needs `supabase/migrations/20261231_01_operator_tagline.sql` run once before a tagline is saved. Until then nothing changes for visitors; saving a tagline would fail.
- Only admins can set it. Operators cannot edit their own yet.
