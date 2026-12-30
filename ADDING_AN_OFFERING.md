# Adding an offering

No code, no deploy. Everything below happens in the back office of the booking app.

## Steps

1. Open https://book.descubrecatano.com, scroll to the bottom, click **Operator Portal**, enter your email, click **Email me a sign-in link**, then open the link in that email.
2. Click the **Offerings** tab, then **+ New**. A panel opens on the right (full screen on a phone).
3. Pick the kind. It cannot be changed later.
   - **Fixed-Slot Activity**: a session with set start times (tour, class, timed entry).
   - **Duration Rental**: a rental priced by the hour, by package or by the day.
   - **Open Day Pass**: one price per guest for a date, with no start time.
   - Leave **Multi-Leg Bundle** alone. It is wired to the two existing scooter tours.
4. Fill in the title, the short description, the price with the places per start time (rentals: the rates), the start times, the meeting point. Click **+ Add to Draft**. The offering opens in the panel on the **Basics** tab with **Status** on **Draft**.
5. Go through the five tabs: **Basics**, **Price**, **Schedule**, **Homepage**, **Rules** (see the table below). Fields with two languages show one at a time; click **es** above a field to replace the Spanish text, which starts as a copy of the English. A red dot on a tab, a red outline on a field, both mean an edit that is not published yet.
6. Check the preview: **Homepage** shows the card in its place among the homepage cards ("Card 2 of 8"), **Booking page** shows the top of the offering's own page. On a wide screen it sits beside the form; otherwise it is at the bottom of the **Homepage** tab. A greyed-out preview means the public cannot see that surface in the current status.
7. On **Basics**, pick the **Status** (see the second table).
8. At the bottom of the panel, click **N unpublished changes** to read the list, then click **Publish live**. Staff see **Send for approval** instead; an admin or operator approves it in the **Requests** tab. With the panel closed, the same list plus buttons sit in the **Unpublished changes** box above the offerings.

To change an offering later: **Offerings** tab, click its row, edit, **Publish live**. To retire one: set **Status** to **Archived**, then **Publish live**. Close the panel with **✕** or the Esc key; unpublished edits stay in the draft.

## The form

| Tab | Fields |
| --- | --- |
| Basics | Status, Title, Short description, Long description, Meeting point, Map link, Duration, Partner name |
| Price | Price with places per start time (rentals: the rates), Price is per, Units |
| Schedule | Departure times, Days it runs, Closed dates, Back to your ship |
| Homepage | Category, Sort order, Featured, Address, Photos |
| Rules | Minimum age, Maximum weight, Restrictions, Waiver template |

| Field | What it does |
| --- | --- |
| Address | The link: `book.descubrecatano.com/<address>`. Lower-case letters, numbers, hyphens. Blank uses the title. Changing it later breaks links already shared. |
| Category | The homepage filter the card belongs to. **None keeps the offering off the homepage** (it stays on the booking app). |
| Sort order | Lower numbers come first. |
| Featured | Sent to the homepage with the card. |
| Long description, Duration (EN, ES) | Shown at the top of the offering's own page. |
| Photos | One main photo (card, page) plus up to 8 gallery photos. JPEG, PNG or WebP; large photos are shrunk on upload. Admins or operators only. |
| Price is per | Person, Unit or Group. A label for now: Group does not change what is charged. |
| Units (rentals) | How many can be out at the same time. Hidden for a rental tied to a location under **Scooters from**, which uses that location's scooter count. |
| Minimum age, Maximum weight, Restrictions | Shown to guests under "Requirements". |
| Map link | Adds a "Map" link next to the meeting point. |
| Partner name | Shown to guests as "Operated by". |
| Days it runs, Closed dates | Sent to the homepage. Not enforced at checkout yet. |
| Waiver template | A reference only. Every booking uses the current rider agreement. |
| Back to your ship, minutes | Shows the cruise-guest line on the offering's page. Not enforced. |

Admins also see **Operated by**, **Booking**, **Scooters from** (Basics), **Charge taxes**, **Jump seat add-on**, **Fees & Deposits** (Price), **Ride now** (Schedule). An offering appears on a location page (for example the Cataño page) only when an admin picks that location under **Scooters from**; without it, guests find it at its own address or at `/all`.

## Status

| Status | Homepage | Booking app |
| --- | --- | --- |
| Draft | Hidden | Hidden |
| Waitlist | Card with a "Join the waitlist" form | Not on sale; its address shows the full list |
| Bookable | Card with a "Book" button | On sale at its own address |
| Archived | Hidden | Hidden; earlier bookings stay on the **Bookings** tab |

A published change shows in the booking app on the next page load, on the homepage within about a minute. Homepage cards follow this list once the new homepage is live.

## Before switching to Bookable

- The price is right, with at least one start time (sessions) or one rate (rentals).
- A main photo is in place; the Spanish texts are translated.
- Make one test booking at the offering's address with **Cash at check-in**, find it on the **Bookings** tab, then cancel it there.
