# Known release gates — 2 Dec 2026

The connected Supabase project currently reports 4 confirmed Auth users, 4 active staff profiles, 1 active branch, 1 active cluster, 1 device record, and no receipts or sales. The app's critical workflows therefore still require controlled staging tests; the small live data set is not proof of full operational correctness.

The 1.8.0 backend hardening revoked `PUBLIC`/`anon` execution on private trigger functions and private IMEI-deletion/message RPC implementations, retained authenticated execution for the public authenticated wrappers, updated the IMEI-deletion request RLS policy to use `(SELECT auth.uid())`, and added indexes for eight foreign-key columns flagged by the Supabase Performance Advisor.

Latest advisor observations:
- Security: leaked-password protection remains disabled and should be enabled before further staff onboarding.
- Performance: the eight reported foreign-key index gaps and one auth init-plan finding were addressed. Unused-index findings were informational and were not blindly removed because their usefulness depends on workload.
- Health: no findings.

The source package passes TypeScript/TSX syntax transpilation and ZIP integrity. npm dependency installation timed out while reaching the package registry, so `npm run typecheck` and `npm run build` remain unverified. The target AppMint APK and Android WebView/offline workflows have not been tested in this environment.

See `CLEANUP_AUDIT_1.8.0.md` and `RELEASE_TEST_PLAN.md` for the complete checklist.
