# SELERO COFFEE OS

A mobile-first café operations PWA for Selero Coffee. The sample workspace is clearly labeled and separate from authenticated Supabase records.

## Login

- The sign-in screen accepts `staff01` and `staff02`, mapped to `staff01@gmail.com` and `staff02@gmail.com` in Supabase Auth.
- The administrator keeps using the existing Supabase email and password.
- Passwords are entered at runtime only; none are stored in this source.
- Staff accounts must exist in Supabase Auth and have a `profiles` row with the same business ID and role `cashier`. The application does not expose public registration.
- `cashier` is the database role for staff. RLS policies in the migrations enforce business access and role permissions; hiding a menu item is not the security boundary.
- Remember me stores the Supabase session persistently. When unchecked, the session is limited to the browser tab. Logout clears both storage locations.

## Supabase setup

The project uses the existing Supabase project. Do not put a service-role key in this browser app. For local development, copy `.env.example` to `.env.local` and fill in the public project URL and publishable/anon key. `.env.local` is ignored by Git.

To activate staff logins, create Auth users for the two mapped addresses in Supabase Authentication, choose their passwords there, and add their `profiles` rows with role `cashier` and the café's existing `business_id`. Keep the existing administrator profile and business data.

The app has no registration screen. For full project-level enforcement, turn off **Allow new users to sign up** in Supabase Authentication settings; that setting is controlled by Supabase, not this static frontend.

## Run and verify

- `npm run dev` starts the local app.
- `npm run test:auth` checks username mapping, protected workspace gating, and remember/logout storage behavior.
- `npm run build` type-checks and builds the static PWA.

## Deployment compatibility

The Vite build uses relative asset paths, so it works at the domain root and under a GitHub Pages repository path. The manifest and service worker also resolve relative to the installed app scope. No server-side route fallback is required because navigation is handled within the app.

Production preview: https://selero-coffee-os.ahmad-aloul-2005.chatgpt.site

## Sales history, real-time updates, and notifications

The admin dashboard listens to Supabase Realtime for new or changed sales. Sales History supports today, yesterday, 3/7/30 days, this month, all dates, and a custom range; it also includes payment/status filters, search, sorting, pagination, details, CSV export, browser print, cashier correction requests, and audited admin cancel/restore. Cancel/restore adjusts recipe inventory in the same database transaction. Cashiers can only see their own sales and request corrections; RLS and database RPCs enforce these permissions.

Apply `supabase/migrations/202612040001_sales_notifications_history.sql` once in Supabase SQL Editor (or using the Supabase CLI linked to the existing project) before using Sales History and the notification inbox. The migration is additive and preserves existing records. The old dashboard and checkout remain available before migration; history and notifications show a setup error until then.

The in-app inbox records sales, staff-entered expenses, shift closures, low-stock threshold crossings, and correction requests. It is saved in PostgreSQL and updates live while the admin is online. Background device push uses `supabase/functions/dispatch-push`; it requires owner setup:

1. Generate a VAPID key pair locally, for example `npx web-push generate-vapid-keys`. Never commit the private key.
2. Set only the public key as `VITE_VAPID_PUBLIC_KEY` in the GitHub Pages build environment and local `.env.local`, then rebuild/redeploy.
3. Set Edge Function secrets in the existing Supabase project: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a real mailto or HTTPS contact), and `APP_URL` (the full HTTPS PWA URL). Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions; never put the service-role key in frontend files.
4. Deploy with Supabase CLI: `supabase functions deploy dispatch-push`.
5. Open **Notifikasi** on the admin device, choose **Aktifkan di perangkat ini**, and allow notifications. On iPhone/iPad, install the site to the Home Screen first.

The project does not generate or commit push credentials. Until VAPID is configured, saved in-app notifications work after applying the migration, while background push remains inactive. No Telegram bot credentials are needed or included.

