# NAKS SALES APP — release requirements (1.8.0)

## Backend checks completed on 2 Dec 2026
- [x] Public tables have row-level security enabled (23 tables observed).
- [x] No private-schema functions are executable by `anon` after the 1.8.0 grant cleanup.
- [x] `get_dashboard_summary()` uses invoker security and authenticated-only execution.
- [x] Staff account Edge Functions are deployed with JWT verification enabled (verify again before production rollout).
- [x] Role-scoped stock allocation and return-to-allocator functions are deployed.
- [x] IMEI deletion requests require Admin approval; sold-device deletion is blocked.
- [x] Messaging and notification RPCs are authenticated; notification/receipt event triggers are deployed.
- [x] Offline operation ledger supports idempotency keys and server-side conflict/rejection results.
- [x] Indexes added for the eight foreign-key performance findings; IMEI deletion RLS policy uses `(SELECT auth.uid())`.
- [ ] Enable leaked-password protection in Supabase Auth before onboarding more staff.

## Current live-data snapshot
- 4 confirmed Auth users and 4 active staff profiles.
- 1 active branch and 1 active cluster.
- 1 device record; 0 receipts and 0 sales at the time of the last check.
- These counts are not end-to-end transaction test evidence.

## Source/package checks
- [x] Responsive React/TypeScript screens for inventory, receiving, allocation, receipts, transfers, team, settings, notifications, reports and sync queue.
- [x] Encrypted per-device offline vault and IndexedDB operation queue remain in source.
- [x] Source syntax transpilation passed.
- [x] ZIP archive integrity passed.
- [ ] Dependency installation and `npm run typecheck` (package registry timed out in preparation environment).
- [ ] `npm run build` and inspection of generated `dist/` bundle.
- [ ] Import and build through AppMint on the target Android phone.

## Required staging tests before production use
- [ ] Test Admin, Manager, Team Leader and Sales Agent permissions independently.
- [ ] Test receiving → manager allocation → team leader allocation → agent receipt request → approval → final sale.
- [ ] Test return-to-allocator and accepted/declined transfer history.
- [ ] Test duplicate IMEI and duplicate sale protection under retries/concurrent requests.
- [ ] Test Admin-approved IMEI deletion and confirm sold devices cannot be deleted.
- [ ] Test notifications, audience targeting and 24-hour expiry after read.
- [ ] Test offline unlock, queue persistence, reconnect sync, duplicate operation IDs and conflict reporting on Android.
- [ ] Test multi-device refresh and RLS isolation between branches/clusters.

Do not label the release production-certified until every unchecked build and runtime test has passed.
