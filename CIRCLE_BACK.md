# Circle back

Everything deferred, simplified or assumed in the booking app while adding offerings as data, deep links and the homepage catalog.

## Risks

- **Hobby plan risk.** The app launches on the Vercel Hobby plan on purpose. Hobby is for non-commercial use only, so Vercel can pause the project. Scheduled jobs on Hobby run inside a timing window, not at an exact minute, and are capped per team per month; the 15-minute job (`/api/cron`) uses about 2,900 runs a month of a 5,000 team-wide allowance, and other projects in the team count against the same allowance. **Trigger to move to Pro:** the first paid booking from a real customer, any pause or warning from Vercel, a second scheduled job in the team, or reminders arriving late enough to matter.
- **One database.** Preview deployments have no settings and are behind Vercel sign-in, so nothing that needs the API can be tested before a merge. Automated tests cover the logic; live checks happen on production after merge.

## Assumptions

- **Offerings stay in the JSON catalog** (`catalog` table, row `live`). The new listing fields were added to each offering instead of moving to one database row per offering, so pricing, publishing and change requests work as before.
- **"Rental" and "session" are derived from the existing type:** `duration_rental` is a rental; every other type is a session.
- **Status.** An offering without a status is `bookable`, which is how every offering behaved before statuses existed.
- **Slug.** An offering without a slug gets one from its English title. Addresses the app already uses (`plan`, `q`, `srpr`, `all`, …) cannot be taken.
- **Pricing model `per_group`** is stored and shown, but the checkout still prices per person or per unit. Charging a flat group price is a payment-logic change and needs approval first.

## Deferred

- Move the operator console to its own subdomain with hardened sign-in.
- Confirmation emails for waitlist sign-ups, and "now bookable" notifications when an offering opens.
- Replace placeholder content and AI images (seeded Immersive Art Museum and Jet ski tour included).
- Observability and alerting on `/api/catalog`, `/api/interest` and the booking functions.
- Full bilingual coverage of every new field and screen.
- Partner and vendor ticketing, payouts and commission for non-scooter offerings.
- Bundles, group discounts, seasonal pricing and blackout calendars beyond the simple blackout-date list.
- Per-offering waiver templates and age-gate rules beyond the stored reference and minimum age.
- Exact wording of the ship-time guarantee (kept in one constant until confirmed).
