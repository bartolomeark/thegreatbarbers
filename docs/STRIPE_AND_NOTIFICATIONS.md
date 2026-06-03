# Stripe payments & appointment notifications

## Overview

- **Payments**: Stripe Checkout (PCI-compliant — card data never touches your server).
- **Confirm payment**: Stripe webhook updates the appointment in Supabase.
- **Reminders**: Supabase Edge Function `send-appointment-reminders` (email via Resend, SMS via Twilio).

## 1. Run database migration

In Supabase **SQL Editor**, run:

`supabase/migrations/002_payments_notifications.sql`

Then run:

`supabase/migrations/003_deposit_hold_expiry.sql`

## 2. Stripe setup

1. Create account at [stripe.com](https://stripe.com).
2. Enable **Philippine Peso (PHP)** in Stripe Dashboard → Settings → Payments.
3. Copy **Secret key** (`sk_test_...` or `sk_live_...`).
4. Install Supabase CLI and link project:

```bash
npm install -g supabase
supabase login
supabase link --project-ref YOUR_PROJECT_REF
```

5. Set secrets:

```bash
supabase secrets set STRIPE_SECRET_KEY=sk_test_xxx
supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_xxx
supabase secrets set APP_URL=https://your-site.com
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
supabase secrets set SUPABASE_ANON_KEY=your-anon-key
```

6. Deploy functions:

```bash
supabase functions deploy create-checkout-session
supabase functions deploy stripe-webhook
supabase functions deploy process-refund
supabase functions deploy send-appointment-reminders
```

7. **Webhook** in Stripe Dashboard → Developers → Webhooks → Add endpoint:

   - URL: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/stripe-webhook`
   - Events: `checkout.session.completed`, `checkout.session.expired`
   - Copy signing secret → `STRIPE_WEBHOOK_SECRET`

## 3. Email reminders (Resend)

1. Sign up at [resend.com](https://resend.com).
2. Verify your sending domain.
3. `supabase secrets set RESEND_API_KEY=re_xxx`
4. `supabase secrets set RESEND_FROM_EMAIL=bookings@yourdomain.com`

## 4. SMS reminders (Twilio, optional)

1. Twilio account + Philippines-capable number.
2. Set secrets: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`

## 5. Schedule reminder cron

In Supabase Dashboard → **Database** → **Extensions**, enable `pg_cron` if available, or use an external cron (e.g. cron-job.org) to POST hourly:

```
POST https://YOUR_PROJECT_REF.supabase.co/functions/v1/send-appointment-reminders
Authorization: Bearer YOUR_CRON_SECRET
```

Set `CRON_SECRET` in Supabase secrets.

## 6. Auto-cancel unpaid holds (recommended)

Run every 5 minutes:

```
POST https://YOUR_PROJECT_REF.supabase.co/functions/v1/expire-pending-appointments
Authorization: Bearer YOUR_CRON_SECRET
```

This cancels `pending_deposit` appointments whose `deposit_expires_at` has passed, so the slot becomes available again.

## 7. Contact info at login

Users must save **email + mobile (09XXXXXXXXX)** on `/account/contact` before using dashboards. This powers reminders for clients and barbers.

## Security notes

- Never put `STRIPE_SECRET_KEY` in the React app — only in Edge Functions.
- Webhook verifies Stripe signatures.
- Checkout only allowed for the appointment owner (profile id or matching phone).
