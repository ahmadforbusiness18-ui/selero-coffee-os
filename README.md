# SELERO COFFEE OS

A mobile-first café operations PWA for Selero Coffee. The app has an explicitly labeled, session-only sample workspace and an authenticated Supabase mode. The sample figures in the preview are illustrative; they are not real business records.

## Start locally

1. Install Node.js 20 or newer.
2. Run `npm install` and then `npm run dev` in this folder.
3. Choose **Explore sample workspace** to preview the app without an account.

No Supabase account, payment, credentials, or deployment is needed to preview the sample workspace.

## Connect Supabase

Create a Supabase project, then run `supabase/migrations/202612020001_initial_schema.sql` in its SQL Editor. The schema uses PostgreSQL row-level security and Asia/Jayapura / IDR business defaults. Sales and recipe deductions run in one database transaction; a cashier cannot submit a sale without an open shift or enough stock.

Create the first admin without putting a password or service key in this project:

1. In Supabase Authentication, create or invite your own user. Use your real email and Supabase's invite/reset flow to set the password.
2. Run `insert into public.businesses(name) values ('Selero Coffee') returning id;` in the SQL Editor and copy the returned business ID.
3. Find the user's UUID in Authentication → Users, then run this query after replacing the two quoted placeholders with those real values:

   ```sql
   insert into public.profiles(id, business_id, full_name, role)
   values ('AUTH_USER_UUID', 'BUSINESS_UUID', 'Your name', 'admin');
   insert into public.business_settings(business_id, loyalty_enabled)
   values ('BUSINESS_UUID', false);
   ```

4. Add your real products, ingredients, and recipes in the Supabase Table Editor. Use the same business ID on each row and exact ingredient IDs in each recipe. Avoid the example figures in the preview unless you want to enter your own data.
5. Invite staff in Supabase Authentication, then add one `profiles` row per staff member with `role = 'cashier'` and the same business ID. Do not collect or share staff passwords in chat.
6. Copy `.env.example` to `.env.local` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` using the project's public URL and publishable/anon key. Never put a Supabase `service_role` key in a browser app.
7. Restart the local app and sign in. Database access is limited by RLS policies on every business table. Admins see business records and reports; cashiers see the menu, their own shifts and sales, and can check out only through the transactional `checkout_sale` function.

## Included modules

- Email/password authentication against Supabase Auth, with admin/cashier navigation based on the database profile.
- Cashier POS with item quantities, cash/QRIS/transfer, shift checks, and atomic sale plus inventory deduction.
- Ingredients and recipe tables, low-stock alerts, and transactional restocking.
- Expenses, shifts, reports, team access records, and a database audit trail.
- Optional loyalty setting and buy-five-get-one preview UI. The production checkout does not yet issue or redeem loyalty stamps.
- Indonesian cashier interface, admin language selector (Indonesian, English, Arabic), IDR display, Asia/Jayapura dates.
- Installable app manifest, app icon, and a small app-shell service worker. Checkout requires a live database connection.

## Current scope and limits

Sample workspace changes are kept in React state for that browser session; they are not synced across devices. In the live Supabase workspace, menu setup and staff invitations are currently completed in Supabase's Table Editor/Auth dashboard. Report charts and sales comparisons still use clearly identified illustrative trend data; use the transaction and expense tables for exact actual totals. This folder contains no real account credentials and has not been deployed. Netlify states its Free plan permits commercial projects, subject to its plan limits. Its current Free plan has a monthly credit cap and no service-level commitment, so evaluate reliability before using it as the sole host for daily POS operations. Supabase Free projects can pause after one week of inactivity. No host or paid service has been activated here.

## Build

Run `npm run build` to type-check and create the static PWA bundle in `dist/`.

