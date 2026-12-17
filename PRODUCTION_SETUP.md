# Wheelz: Production Setup (Bookings, Stripe Payments, Confirmation Emails)

## How it works

```
Customer fills checkout ──► POST /api/bookings ──► server re-prices, checks seats,
                                                   saves booking (pending_payment),
                                                   creates Stripe PaymentIntent
            ◄── clientSecret ──┘
Customer enters card in Stripe Payment Element ──► Stripe charges the card
Stripe ──► POST /api/webhooks/stripe ──► booking marked "paid"
                                          ──► customer receipt + operator alert (Resend)
```

## Where the files go

```
wheelz-app/                  ← repo root (same folder as package.json)
├── api/                     ← Vercel turns each file here into a URL
│   ├── bookings.js          → https://your-site.vercel.app/api/bookings
│   └── webhooks/
│       └── stripe.js        → https://your-site.vercel.app/api/webhooks/stripe
├── server/                  ← shared server-only code (never sent to the browser)
│   ├── catalog.js           ← prices, taxes, fees (what customers are actually charged)
│   ├── pricing.js
│   ├── capacity.js
│   ├── emails.js
│   └── clients.js
├── supabase/schema.sql      ← run once in Supabase
├── src/App.jsx              ← React app (checkout now uses Stripe Payment Element)
├── .env.example
└── package.json             ← adds stripe, supabase, resend, Stripe React; pins Node 22+
```

`api/` must sit at the repo root, NOT inside `src/`. Anything in `src/` is shipped to the browser.

## Step 1: Copy the files in
Unzip `wheelz-production-files.zip` over your local `wheelz-app` folder (it replaces
`src/App.jsx`, `package.json`, `package-lock.json`, `.gitignore`), then run `npm install`.

## Step 2: Accounts
1. Stripe (test mode first): Dashboard → Developers → API keys.
2. Supabase: Project Settings → API (Project URL + `service_role` key).
3. Resend: Domains → add your domain → add the DNS records it shows → wait for "Verified". Then API Keys → create.
4. Vercel: project connected to the GitHub repo.

## Step 3: Create the database table
Supabase → SQL Editor → New query → paste `supabase/schema.sql` → Run.
Row Level Security is on with no public policies, so only your server can read customer data.

## Step 4: Environment variables
Copy `.env.example` to `.env.local` and fill it in for local testing.
Add the same 8 variables in Vercel → Project → Settings → Environment Variables.
Never put a secret behind a `VITE_` prefix; Vite ships those to the browser.

## Step 5: Test locally
```bash
npm i -g vercel
vercel link
vercel dev        # runs the React app AND /api (plain `npm run dev` does NOT run /api)
```
Second terminal, forward Stripe webhooks:
```bash
brew install stripe/stripe-cli/stripe
stripe login
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```
Put the printed `whsec_...` into `.env.local` as `STRIPE_WEBHOOK_SECRET`, restart `vercel dev`.

Book with test card `4242 4242 4242 4242`, any future expiry, any CVC. Then check:
- Stripe → Payments shows the charge
- Supabase → Table Editor → bookings row shows `paid`
- Customer and operator emails both arrive

Also try `4000 0025 0000 3155` (bank verification) and `4000 0000 0000 0002` (declined).

## Step 6: Deploy
Commit and push to `main`; Vercel deploys automatically.

## Step 7: Production webhook
Stripe → Developers → Webhooks → Add endpoint
- URL: `https://YOUR-DOMAIN/api/webhooks/stripe`
- Events: `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`

Copy its signing secret into Vercel `STRIPE_WEBHOOK_SECRET` → Redeploy.

## Step 8: Go live
1. Activate your Stripe account (business + bank details).
2. Swap to live keys (`sk_live_`, `pk_live_`) in Vercel and create a live-mode webhook (it has its own `whsec_`).
3. Apple Pay: Stripe → Settings → Payment methods → Apple Pay → add your domain.
4. Redeploy, make one small real booking, refund it in Stripe.

## Changing prices
Prices and offerings live in the Supabase `catalog` table. Until an admin publishes for the
first time, the defaults in `shared/catalog.js` apply. Checkout always charges the published
catalog, so the storefront and Stripe always match.

## Operator Portal sign-in

How it works: an operator clicks "Operator Portal" → enters their email → if it is in
`OPERATOR_ALLOWED_EMAILS`, they get a one-time sign-in link (sent through Resend) → the link
signs them in and the manifest loads real paid bookings from Supabase via `/api/operator`.
Anyone else gets the same "check your inbox" message but no email, and the server refuses to
return bookings to them.

Setup (one time):
1. Add to `.env.local` and Vercel:
   ```env
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx
   OPERATOR_ALLOWED_EMAILS=jkhalif@kreschpr.com,akresch@kreschpr.com,nveintimilla@kreschpr.com,kevin.ortiz@vcm-pr.com
   ```
   Plain text, comma-separated, no spaces. To add or remove an operator, edit this list and redeploy.
2. Supabase → Authentication → URL Configuration:
   - Site URL: `https://YOUR-DOMAIN`
   - Redirect URLs: add `https://YOUR-DOMAIN/**` and `http://localhost:3000/**`
3. Test: click "Operator Portal" in the footer, enter an allowed email, open the link.

## Roles: admin vs operator
- `ADMIN_EMAILS` (comma-separated) = admins. They see everything, publish price and offering
  changes live, approve or decline suggestions, and verify IDs at the dock.
- Everyone else in `OPERATOR_ALLOWED_EMAILS` = operators. They see the bookings dashboard and
  waivers, verify IDs at the dock, and can only submit suggestions (price changes, new
  offerings). Admins get an email for each suggestion, and the operator gets an email with the decision.

## Waivers, ID uploads and signatures
1. Re-run `supabase/schema.sql` in the SQL Editor. It is safe to re-run, and it adds `waiver_token`,
   the `booking_waivers`, `catalog` and `change_requests` tables, and a private `waivers` storage bucket.
2. Add `PUBLIC_SITE_URL=https://YOUR-DOMAIN` in Vercel. Email links and QR codes use it.
3. Flow: the confirmation email has a "Sign waiver" button plus a check-in QR code. Each rider
   opens the link, uploads a photo of their ID, accepts the terms and signs. The rider (or
   booking contact) gets a copy, and operators get an alert showing progress (for example, 1 of 2 signed).
4. At the dock: scan the QR code (it opens the portal on that booking). Then compare the ID photo,
   click "Mark ID verified at dock" or "Sign a rider here" for anyone who has not signed yet.
5. ID photos and signatures are private and are only shown to signed-in staff through
   1-hour links.

## Partner (affiliate) codes
1. Re-run `supabase/schema.sql` (adds `partners`, `partner_payouts` and commission columns on `bookings`).
2. Add `charge.refunded` to your Stripe webhook events (dashboard webhook and the local
   `stripe listen --events ...` command) so refunds remove commission automatically.
3. Portal → Partners (admins only) → Add partner. Default commission is 10% of the experience
   price (no taxes or deposits). Each partner gets a link (`/?ref=CODE`, remembered 30 days)
   and a code customers can type at checkout.
4. Monthly: the "Owed now" amount only counts paid bookings whose tour date has passed. Send the
   money (ATH Móvil, Zelle, ACH), then click "Record payment" and enter the reference. The partner
   gets an email statement. Changing a partner's % only affects new bookings.
5. Collect a W-9 from each partner and ask your accountant which Puerto Rico informative return applies.

## Cash at check-in

1. Re-run `supabase/schema.sql` in the Supabase SQL editor. It is safe to run again, and it adds the cash columns.
2. At checkout, customers choose **Card / Apple Pay** or **Cash at check-in**. Cash needs a mobile number. The booking is saved as "Cash due," and the confirmation and QR emails go out right away.
3. At the dock, staff open the booking from the QR code or the Bookings list and tap **Collect $X cash**, then **Yes, mark paid**. The guest is emailed a receipt. If they don't show, tap **No-show / cancel** to free the seats.
4. Revenue, reports and partner commission count cash only once it is collected.
5. To turn cash off, set `CASH_PAYMENTS=off` in Vercel (and `.env`), then redeploy.

## Reports

Operator Portal → **Reports**. Pick a range (This month, Last month, Year to date, Next 30 days, or custom tour dates).

- **Download Excel**: a Summary sheet that uses live formulas over the Bookings sheet (one row per booking, with filters). If you edit or remove rows, the totals update.
- **Download PDF**: opens the print window. Choose "Save as PDF."
- Operators see everything except partner commission. Admins see commission too.

## Switching to a new Stripe account

1. Run `~/stripe login` and approve the new account in the browser.
2. In the new account, go to Developers → API keys. Copy the publishable (`pk_`) and secret (`sk_`) keys into `.env` and `.env.local`: `VITE_STRIPE_PUBLISHABLE_KEY`, `STRIPE_SECRET_KEY`.
3. Run `~/stripe listen --forward-to localhost:3000/api/webhooks/stripe --events payment_intent.succeeded,payment_intent.payment_failed,payment_intent.canceled,charge.refunded`. Paste the new `whsec_` into `STRIPE_WEBHOOK_SECRET` in `.env`, then restart `npx vercel dev`.
4. Test with card 4242 4242 4242 4242.
5. For production, update the same three variables in Vercel. In the new account, add a webhook endpoint at `https://YOUR-DOMAIN/api/webhooks/stripe` with the 4 events above, put its signing secret in Vercel, and redeploy.
6. Register your domain for Apple Pay in the new account (Settings → Payment methods → Apple Pay).
7. Refunds for bookings paid under the old account must be issued in the old account's dashboard.
