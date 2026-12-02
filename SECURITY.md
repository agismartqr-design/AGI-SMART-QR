# Security checklist

- Authentication is Supabase Auth email/password. Public sign-up is not implemented. The first Admin Auth user must be created directly in Supabase and then linked through `scripts/bootstrap-first-admin.sql`.
- All staff profile/branch/cluster scopes are enforced by RLS and backend functions. Hiding a UI menu is not treated as a security control.
- `create-staff-account` and `staff-account-action` use JWT verification. The Supabase service-role key is read only from Edge Function environment secrets and is not present in this frontend source package.
- `.env.local` contains only the publishable browser key and project URL. Publishable keys are expected to be visible in a client bundle; RLS and server-side permissions protect the data.
- `get_dashboard_summary()` is SECURITY INVOKER. It relies on RLS for devices, sales, ageing and notifications. Execution is granted to `authenticated` and revoked from `anon`/`public`.
- Offline operations are actor-bound and idempotent. A queued offline sale is not final until the backend confirms the receipt and sale transaction.
- The current Security Advisor has one warning: leaked-password protection is disabled. Enable it under Supabase Authentication password security settings before onboarding real staff.
- Set `APP_ALLOWED_ORIGIN` to the exact HTTPS production frontend origin in Supabase Edge Function secrets.
- Do not store password values in localStorage, CSV files, or audit details. The Remember me option stores only the email address.
- Do not distribute Android keystores or signing private keys in this ZIP.
