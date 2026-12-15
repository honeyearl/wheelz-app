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
The admin panel only changes what the page displays. What customers are charged comes from
`server/catalog.js`. Update both (or move the catalog into Supabase later).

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
   Plain text, comma-separated, no spaces. To add or remove an admin, edit this list and redeploy.
2. Supabase → Authentication → URL Configuration:
   - Site URL: `https://YOUR-DOMAIN`
   - Redirect URLs: add `https://YOUR-DOMAIN/**` and `http://localhost:3000/**`
3. Test: click "Operator Portal" in the footer, enter an allowed email, open the link.
