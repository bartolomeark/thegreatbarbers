# thegreatbarbers

Scheduling app for a barbershop with three roles: **Client**, **Barber**, and **Head**.

Built with **React (Vite + TypeScript)** and **Supabase** (Auth, Postgres, RLS).

## Features

| Role | Capabilities |
|------|----------------|
| **Client** | Book barber + date/time, conflict & duplicate detection, 50% deposit, reschedule (3+ days), rate barbers |
| **Barber** | Today's schedule, mark sessions done, walk-in tokens, rate clients, emergency cancel requests |
| **Head** | Leaderboard, manual token/session verification, approve emergencies & refunds, broadcast messages, monthly stats |

## Setup

### 1. Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run the full script:  
   `supabase/migrations/001_initial_schema.sql`
3. In **Authentication → Providers**, enable Email.
4. Copy **Project URL** and **anon public key**.

### 2. Environment

```bash
cp .env.example .env
```

Edit `.env`:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

### 3. Install & run

```bash
npm install
npm run dev
```

Open http://localhost:5173

### 4. Create users

1. **Register** at `/register` — choose role: Client, Barber, or Head.
2. Confirm email if Supabase requires it (disable confirm in Auth settings for local dev).
3. Barber accounts auto-create a `barbers` row.

## Payments & notifications

See **[docs/STRIPE_AND_NOTIFICATIONS.md](docs/STRIPE_AND_NOTIFICATIONS.md)** for:

- Stripe Checkout (secure card deposits)
- Email/SMS reminders 24h and 2h before appointments
- Refunds when Head approves barber emergencies

Run migration `002_payments_notifications.sql` after the initial schema.

## Notes

- **Broadcasts** queue rows in `broadcast_deliveries`; wire Twilio for bulk SMS if needed.
- **Work hours**: 9 AM–6 PM, 30-minute slots (editable in `shop_settings` table).
- **Reschedule**: minimum 3 days before appointment (`min_reschedule_days` in settings).

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run preview` | Preview build |

## Project structure

```
src/
  pages/          # Home, Book, Login, role dashboards
  components/     # Layout, Card, ProtectedRoute
  contexts/       # Auth
  hooks/          # Shop settings
  lib/            # Supabase client
  utils/          # Scheduling helpers
supabase/
  migrations/     # Database schema + RLS
```
