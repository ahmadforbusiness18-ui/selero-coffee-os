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
