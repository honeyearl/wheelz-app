# Adding an offering

No code, no deploy. Everything below happens in the back office of the booking app.

## Steps

1. Open https://book.descubrecatano.com, scroll to the bottom, click **Operator Portal**, enter your email, click **Email me a sign-in link**, then open the link in that email.
2. Click the **Offerings** tab, then **+ New offering**.
3. Pick the kind. It cannot be changed later.
   - **Fixed-Slot Activity**: a session with set start times (tour, class, timed entry).
   - **Duration Rental**: a rental priced by the hour, by package or by the day.
   - **Open Day Pass**: one price per guest for a date, with no start time.
   - Leave **Multi-Leg Bundle** alone. It is wired to the two existing scooter tours.
4. Fill in the title, the short description, the price with the places per start time (rentals: the rates), the start times, the meeting point. Click **+ Add to Draft**. The offering opens with **Status** on **Draft**.
5. Fill in the rest of the form (see the table below). Replace the Spanish title plus description, which start as copies of the English.
6. Check the two previews at the bottom of the form: **Homepage card**, **Booking page**. A greyed-out preview means the public cannot see that surface in the current status.
7. Pick the **Status** (see the second table).
8. In the red **Unpublished changes** box, read the list, then click **Publish live**. Staff see **Send for approval** instead; an admin or operator approves it in the **Requests** tab.

To change an offering later: **Offerings** tab, click its row, edit, **Publish live**. To retire one: set **Status** to **Archived**, then **Publish live**.

## The form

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

Admins also see **Operated by**, **Booking**, **Scooters from**, **Charge taxes**, **Jump seat add-on**, **Fees & Deposits**. An offering appears on a location page (for example the Cataño page) only when an admin picks that location under **Scooters from**; without it, guests find it at its own address or at `/all`.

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
