# Wheelz Setup Guide

This guide takes you from zero to a live booking site. It covers taking card and cash payments, sending emails, waivers, check-in, partners and reports. Follow the parts in order. Each step says exactly where to click and what you should see.

**Quick reference: the 4 Stripe events.** You need these in two places: the Terminal command and the Stripe webhook.

```
payment_intent.succeeded
payment_intent.payment_failed
payment_intent.canceled
charge.refunded
```

| Event | What it does in Wheelz |
|---|---|
| `payment_intent.succeeded` | Marks the booking **paid**, then sends the confirmation, QR code and staff alert |
| `payment_intent.payment_failed` | Marks the booking **payment failed** and frees the seats |
| `payment_intent.canceled` | Marks the booking **canceled** and frees the seats |
| `charge.refunded` | Records the refund and removes any partner commission |

---

## Part 0: Words used in this guide

- **Terminal**: the Mac app for typing commands (Applications → Utilities → Terminal). Paste a command, press Return.
- **Project folder**: `~/Desktop/wheelz-app`. Every command below starts with `cd ~/Desktop/wheelz-app`.
- **Settings files**: `.env` and `.env.local` in the project folder. Both hold your keys for running on your Mac, and they **must be identical**. The server part of the app reads `.env`; the browser part reads `.env.local`. Their names start with a dot, so Finder hides them (press Cmd + Shift + . to show them).
- **Vercel**: hosts the live website. It has its own copy of the same settings (Settings → Environment Variables).
- **Test mode / Sandbox**: Stripe's practice mode. Keys start with `sk_test_` and `pk_test_`. No real money moves.
- **Webhook**: Stripe's way of telling Wheelz "this payment went through." Without it, card bookings never get marked paid and no emails go out.
- **Redeploy**: tells Vercel to rebuild the site. **Changes to Vercel settings only take effect after a redeploy.**

---

## Part 1: Accounts you need (one time)

| Service | What it's for | Where to sign up |
|---|---|---|
| Stripe | Card and Apple Pay payments | stripe.com |
| Supabase | Database (bookings, waivers, staff sign-in) | supabase.com |
| Resend | All emails (confirmations, receipts, sign-in links) | resend.com |
| Vercel | Hosts the website | vercel.com (connect it to the GitHub repo) |

**Resend domain (important for fast, non-spam emails):** Resend → Domains → Add domain → add every DNS record it shows at your domain provider → wait until every check is green ("Verified"). Your `EMAIL_FROM` address must use this domain.

---

## Part 2: Your settings (all 13)

Fill these into `.env.local`, then make `.env` an identical copy (Part 4 shows how). Later you'll add the same names and values in Vercel.

| Name | What to put | Where to find it |
|---|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_...` | Stripe → Developers → API keys → Secret key → Reveal |
| `VITE_STRIPE_PUBLISHABLE_KEY` | `pk_test_...` | Stripe → Developers → API keys → Publishable key |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` | **On your Mac:** printed by the Terminal command in Part 4. **On Vercel:** from the Stripe webhook in Part 6. These two are different values. |
| `SUPABASE_URL` | `https://xxxx.supabase.co` | Supabase → Project Settings → Data API → Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | secret key (`sb_secret_...`, or the older `service_role` key) | Supabase → Project Settings → API Keys |
| `VITE_SUPABASE_URL` | same as `SUPABASE_URL` | same |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_...` | Supabase → Project Settings → API Keys |
| `RESEND_API_KEY` | `re_...` | Resend → API Keys → Create |
| `EMAIL_FROM` | `Wheelz Bookings <bookings@yourdomain.com>` | Any address on your verified Resend domain |
| `OPERATOR_ALERT_EMAIL` | the address guests reply to. It always gets booking alerts | Your choice |
| `ADMIN_EMAILS` | the owner's email. This is your backup key: it always opens the portal as admin. Add everyone else in the portal under **Team** | Your choice |
| `PUBLIC_SITE_URL` | `https://yourdomain.com` (on your Mac: `http://localhost:3000`) | Your website address |
| `CASH_PAYMENTS` | leave it out (cash on), or `off` | Optional |

Rules:
- Type each line as `NAME=value`: no spaces around `=`, no quotes, no Markdown links.
- Never give a secret a name starting with `VITE_`. Anything named `VITE_` is visible to the public.
- Never paste keys into chat, email or GitHub.

---

## Part 3: Create the database (and after every update)

1. Supabase → SQL Editor → New query.
2. Open `supabase/schema.sql` from the project folder, copy all of it, paste it in, and click **Run**.
3. You should see "Success. No rows returned."

It is safe to run again at any time. **Re-run it whenever you pull an update**, because new features add new columns.

---

## Part 4: Run it on your Mac

### 4a. Get the latest code (every time there's an update)
```bash
cd ~/Desktop/wheelz-app
git pull
npm install
```
If `git pull` complains about `package-lock.json`, run `git checkout -- package-lock.json` and try again.

### 4b. Edit your settings
```bash
cd ~/Desktop/wheelz-app
open -e .env.local
```
Make your changes, save, close TextEdit, then copy the file so both match:
```bash
cp .env.local .env
```

### 4c. Connect the Stripe CLI to your Stripe account (one time per Stripe account)
```bash
~/stripe login
```
Press Return. A browser page opens. Make sure the **correct Stripe account** is selected at the top, then click **Allow access**. Terminal says "Done!"

### 4d. Start the payment listener (Terminal window 1)
This forwards Stripe's payment messages to your Mac. Paste it as one line:
```bash
~/stripe listen --forward-to localhost:3000/api/webhooks/stripe --events payment_intent.succeeded,payment_intent.payment_failed,payment_intent.canceled,charge.refunded
```
You should see: `Ready! Your webhook signing secret is whsec_...`

- The first time you use a new Stripe account, copy that `whsec_...` into `STRIPE_WEBHOOK_SECRET` in `.env.local`, then run `cp .env.local .env`. It stays the same for that account, so you don't need to copy it again.
- **Leave this window open** while testing. If it's closed, card bookings stay "pending" and no emails go out.

### 4e. Start the website (Terminal window 2)
Press Cmd + N for a new Terminal window:
```bash
cd ~/Desktop/wheelz-app
npx vercel dev
```
Wait for `Ready! Available at http://localhost:3000`, then open that address in your browser.

**Restart rule:** after any change to `.env` or `.env.local`, click into window 2, press **Ctrl + C**, and run `npx vercel dev` again.

To stop everything: press Ctrl + C in both windows.

---

## Part 5: Test checklist (on your Mac)

Do these in order. Each line says what you should see.

| # | Test | Expected result |
|---|---|---|
| 1 | Book with card `4242 4242 4242 4242`, any future date, any CVC | Confirmation screen. Window 1 shows `payment_intent.succeeded` with `[200]`. |
| 2 | Check Stripe → Payments | The payment is listed |
| 3 | Check Supabase → Table Editor → bookings | The row shows `paid` |
| 4 | Check the customer and alert inboxes | Confirmation (with QR code) and the staff alert arrive |
| 5 | Book with `4000 0000 0000 0002` | "Card declined" message, and no emails |
| 6 | Book with **Cash at check-in** | Confirmation arrives right away, with "Pay $X in cash" |
| 7 | Operator Portal → that booking → **Collect $X cash** → **Yes, mark paid** | Status shows Paid, and the guest gets a receipt |
| 8 | Open the "Sign waiver" link from the email, then upload an ID and sign | Waiver emails arrive, and the portal shows 1 of N signed |
| 9 | Stripe → Payments → a test payment → Refund | Window 1 shows `charge.refunded` with `[200]`, and the portal shows Refunded |
| 10 | Operator Portal → sign in with an allowed email | Sign-in link arrives, and the portal opens |
| 11 | Operator Portal → Reports → Download Excel / Download PDF | Files download with this month's bookings |
| 12 | Make a cash booking, then tap **No-show / cancel** on it | The guest gets a "booking was canceled" email, and staff get an alert |
| 13 | Refund part of a test payment in Stripe (e.g. $10), then refund the rest | First a "Refund issued" email, then a "canceled and refunded" email |
| 14 | Operator Portal → Bookings → type part of a name or phone in the search box | Matching bookings appear, including canceled and refunded ones |
| 15 | Operator Portal → Bookings → **Day**, then **Week** | Today's departures grouped by time, then the week at a glance |
| 16 | Operator Portal → Codes → **+ New code** with a discount, then type it at checkout | The discount shows before taxes, and the emails show it too |
| 17 | Cancel a paid test booking from the portal with a full refund | Stripe shows the refund, and the guest gets a "canceled" email |

If something fails, see Part 10.

---

## Part 6: Put it online (Vercel)

### 6a. Add your settings to Vercel
1. Vercel → your project → **Settings** → **Environment Variables**.
2. For each setting in Part 2, either click **Add New** or edit the existing one (click **⋯** → **Edit**). Use the same name and value as your Mac, **except**:
   - `PUBLIC_SITE_URL` = your real web address (for example `https://wheelz.com`), not localhost.
   - `STRIPE_WEBHOOK_SECRET` = the secret from step 6b below, not the one from Terminal.
3. Environments: tick **Production, Preview and Development** for now. When you go live (Part 7), you'll change Production only.
4. **Do not delete variables** unless they appear in no table in this guide. If a name appears twice (once per environment), edit both.

### 6b. Create the Stripe webhook (one per Stripe account and mode)
1. Stripe dashboard → **Developers** → **Webhooks** (also called **Workbench → Webhooks**) → **Create an event destination** (older screens: **Add endpoint**).
2. **Your account** → payload style **Snapshot**. This matters: Wheelz needs Snapshot, not Thin. Leave the API version at its default.
3. Select events: search for and tick all 4 (`payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refunded`). Continue.
4. Destination type: **Webhook endpoint** → Continue.
5. Endpoint URL: `https://YOUR-DOMAIN/api/webhooks/stripe` → Create. Use the address where the **booking site** opens (for Wheelz: `https://book.descubrecatano.com/api/webhooks/stripe`), not your main website.
6. On the webhook page, click **Reveal** under Signing secret, copy the `whsec_...` value, and paste it into Vercel as `STRIPE_WEBHOOK_SECRET`.

### 6c. Supabase sign-in addresses
Supabase → Authentication → URL Configuration:
- Site URL: `https://YOUR-DOMAIN`
- Redirect URLs: add `https://YOUR-DOMAIN/**` and `http://localhost:3000/**`

### 6d. Apple Pay
Stripe → Settings → Payment methods → **Payment method domains** → Add `YOUR-DOMAIN` (no `https://`). Apple Pay then appears on Safari and iPhone. Apple Pay runs through Stripe, with the same fees and payouts as cards.

### 6e. Publish
- The site is built from the GitHub branch `main`. Merging pull request #1 into `main` publishes these changes.
- After **any** settings change in Vercel: Vercel → **Deployments** → the top one → **⋯** → **Redeploy**.

### 6f. Test online
Repeat tests 1–4 and 9 from Part 5 on your real web address. Then check Stripe → Webhooks → your endpoint: the deliveries should show **200**.

---

## Part 7: Go live (real money)

1. Stripe → activate your account (business details and bank account).
2. Switch the dashboard to **live mode** (turn off Test mode or Sandbox). Copy the live keys (`sk_live_...`, `pk_live_...`).
3. Vercel → Environment Variables → edit **Production only**: `STRIPE_SECRET_KEY` and `VITE_STRIPE_PUBLISHABLE_KEY` get the live keys.
4. In live mode, repeat step 6b to create a **live** webhook. It has its own `whsec_`, which goes in Production `STRIPE_WEBHOOK_SECRET`.
5. Add your domain for Apple Pay in live mode too (6d).
6. Redeploy. Make one real, small booking with your own card, check that the emails arrive, then refund it in Stripe.

---

## Part 8: Switching to a different Stripe account

You only edit 3 settings: `STRIPE_SECRET_KEY`, `VITE_STRIPE_PUBLISHABLE_KEY` and `STRIPE_WEBHOOK_SECRET`. Do not delete anything.

1. **Mac:** run `~/stripe login` and choose the new account (Part 4c).
2. **Mac:** put the new account's `sk_` and `pk_` keys in `.env.local`.
3. **Mac:** start the listener (4d). Copy its new `whsec_` into `.env.local`, run `cp .env.local .env`, and restart `npx vercel dev`. Run test 1.
4. **Vercel:** edit the same 3 settings. The webhook secret comes from a new webhook you create in the **new** account (6b), and Apple Pay needs the domain added in the new account (6d). Redeploy.
5. **Old account:** refunds for bookings paid under the old account must be made in the old account's dashboard. Its webhook can stay, so those refunds still update Wheelz. Disable it once there's nothing left to refund.

---

## Part 9: Day-to-day operations

- **Check-in:** Operator Portal → **Open scanner** → point the phone at the guest's QR code, or type the booking ID. Allow camera access the first time. Compare the ID photo, then tap **Mark ID verified at dock**. Use **Sign a rider here** for anyone without a signed waiver.
- **Cash:** at check-in, tap **Collect $X cash** → **Yes, mark paid** (the guest is emailed a receipt). For a no-show, tap **No-show / cancel**. To turn cash off, set `CASH_PAYMENTS=off` in Vercel and redeploy.
- **Cancel a paid booking:** Operator Portal → Bookings → **⋯** → **Cancel & refund**. Pick a full refund, a refund that keeps the non-refundable fees, or no refund. The guest is emailed and the seats open up. Admins and operators see this button; operators only for their own offerings. Staff see **Request cancellation** instead, and their operator or an admin decides under **Requests**.
- **Returns:** open the booking → **Check-in & return**. Record the scooter ID, battery, damage, notes and photos. A scooter marked damaged moves to maintenance and stops counting as available.
- **Return a deposit:** in the same window, choose full, partial or keep. Partial and keep need a reason. Card deposits go back to the card through Stripe; cash deposits are handed back in person and recorded. When the ride ends within 5 days of booking, the card payment is held, not charged: the amount kept is charged at return or cancellation, so no card fee is paid on a returned deposit. A hold still open one day before it expires is charged in full, then refunded at return. The guest is emailed and the booking stays active.
- **Locations and shared scooter count (admins):** Operator Portal → Scooters → **Locations**. Set the address and how many scooters each location has. Every rental and tour that draws from that location shares the count, minus scooters in maintenance. Choose the location for each offering under **Offerings** → **Scooters from**. A rental can also be picked up at other locations (**Also pick up at**); the guest then chooses one when booking.
- **Codes (admins):** Operator Portal → Codes → **+ New code**. One code can do three things, in any mix: open a page from a printed QR, take money off, and credit a partner with a commission. Download the QR as PNG or SVG; it points to `/q/your-code`, so you can change the page or turn it off later without reprinting. Guests can also type the code at checkout. Each code shows scans, bookings and sales. For partners it also shows what is owed: pay it each month, then click **Pay**. Collect a W-9 from each partner.
- **Departure times:** Operator Portal → Offerings → open a tour → edit its times → publish. New offerings have the same editor.
- **Carts:** Operator Portal → Carts lists guests who reached payment but didn't pay. Each gets one automatic reminder about an hour later, with a personal, single-use 10% code that lasts 7 days. To send one yourself, type a percent and click **Send offer**. If the guest's date has passed, the email asks them to pick a new one. The top of the tab shows when reminders last ran. The mailing address in these emails is your first location's address (Scooters → Locations).
- **Scooters:** Operator Portal → Scooters. Admins add scooters and set the location, color, rear seat and who has them. Anyone can open **Maintenance** and add work done, cost and the next service date. **Download Excel** saves the full list and maintenance history.
- **Team:** Operator Portal → Team. Type an email, pick a role, click **Add**. **Admin** does everything. **Operator** runs their own company: offerings and prices, bookings and refunds, scooters, reports, carts and their own staff. An **Operator** in the Wheelz box does the same across Wheelz; codes, payouts, locations, operator shares, taxes and who runs a ride stay with admins. **Staff** check guests in, take cash, record returns and send requests. Untick **Alerts** for anyone who should not get booking emails. To add a company, type its name at the bottom and click **Add operator**; then set **Operated by** on its offerings under **Offerings** and publish.
- **Transfer in (operators):** for a guest who already paid the operator's own booking system (Mariah's Booqable). The operator signs in → Bookings → **Transfer in**. Enter the order number, what the guest already paid, the guest, the ride. Click **Price**, then **Book**. The guest gets the confirmation email with the waiver link. Whatever is still due is collected in cash at check-in. The sale and IVU are recorded only on the part collected here.
- **Transfers in reports:** Operator Portal → Reports lists each transfer under **Transfers, paid to** the operator. That money is not part of Money collected.
- **Operator split (admins):** Operator Portal → Team → type the operator's **Share** percent → **Save**. Reports then shows the split for that operator's own bookings: sales before tax, minus Stripe card fees, divided by the share. Damage waivers and other fees stay with Wheelz unless you tick **Split fees**. Card fees appear a day or two after payment; the card says how many are still pending.
- **Missing a card payment?** Operator Portal → Bookings → **Check Stripe**. It finds payments from the last 30 days that Stripe took but Wheelz missed, and sends the emails.
- **Find a booking:** Operator Portal → Bookings → type a name, email, phone, booking ID or partner code in the search box. Search also covers canceled bookings.
- **Manifest:** Operator Portal → Bookings → **Day** shows each departure (time, experience, guests vs. capacity, who still owes cash or waivers) with a **Check-in** button. **Print manifest** prints a checklist. **Week** shows seven days at a glance; tap a day to open it. Rentals appear twice: at pickup and at return.
- **Booking details:** each booking shows when it was booked (Puerto Rico time), the device (for example "iPhone • Safari") and the approximate city. The city comes from Vercel and is only shown for bookings made on the live site, not on your Mac. No IP address is stored.
- **Pages:** `/` shows Cataño, `/srpr` shows Loíza and Old San Juan, `/all` shows everything. Old links (`/catano`, `/loiza`, `/old-san-juan`) still work.
- **Prices and offerings:** Operator Portal → Offerings. Click an offering to open it; **+ New offering** adds one. On rentals, tick the rates you want to offer (first hour, hourly, 24 hours, extra day) and untick the rest. For set prices such as 2 hours $50 or 4 hours $75, click **Packages** and add one line per price; packages need a 24-hour price too. Set **Operated by** and **Scooters from** to put an offering on an operator's page. Tick **Ride now** on a rental to show a one-tap booking at the top of its page, then choose its hours; it is off until you tick it. Admins and operators publish; staff changes go to **Requests**.
- **Reports:** Operator Portal → Reports. Pick a date range, then **Download Excel** (summary with formulas, plus every booking) or **Download PDF** (choose "Save as PDF").

---

## Part 10: Troubleshooting

| Problem | Fix |
|---|---|
| Blank white page | A `VITE_` setting is wrong (often pasted as a link). Fix it in `.env.local`, run `cp .env.local .env`, then restart. |
| Card booking stuck on "processing," no emails | The listener (window 1) isn't running, or `STRIPE_WEBHOOK_SECRET` doesn't match. Online: Stripe → Webhooks shows the errors. A **404** means the address is wrong (see 6b, step 5). After fixing it, click **Check Stripe** in the portal. |
| Window 1 shows `[400]` | The `whsec_` in `.env` isn't the one window 1 printed. Copy it again, run `cp .env.local .env`, then restart. |
| Staff sign-in email never arrives | The person isn't in the portal under **Team** (the owner must be in `ADMIN_EMAILS`), or `.env` is out of date (run `cp .env.local .env`, then restart). |
| Emails "Delivered" in Resend but late or missing | The recipient's spam filter is holding them. kreschpr.com uses Proofpoint: check its quarantine digest, and ask the email admin to add your sending domain to the safe-sender list. Test with a Gmail address to compare. |
| Emails go to spam | Resend → Domains: every record must be green. |
| Vercel change didn't take effect | Redeploy (6e). |
| `git pull` blocked by `package-lock.json` | `git checkout -- package-lock.json`, then `git pull`. |
