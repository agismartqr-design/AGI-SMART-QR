# NAKS 1.8.0 — code and release audit

## Changes made

- Removed unused icon imports and the unused `unblockOperation` IndexedDB helper.
- Kept the existing business workflows and component boundaries intact rather than risk a broad refactor without an executable test/build environment.
- Added a backend hardening migration: private function grants, IMEI-deletion RLS policy evaluation and missing foreign-key indexes.
- Removed the stale nested-folder import assumption and clarified the phone-only AppMint build steps.
- Updated package metadata and release documentation to 1.8.0.

## Checks completed

| Check | Result |
|---|---|
| TypeScript/TSX syntax transpilation | Passed |
| ZIP CRC/integrity | Passed |
| Public-table RLS inventory | 23 enabled |
| Private functions executable by anon | 0 after hardening |
| Supabase Security Advisor | Leaked-password protection warning remains |
| Supabase Health Advisor | No findings |
| Foreign-key performance findings | Added indexes for the eight flagged FKs |
| RLS auth init-plan finding | Updated policy to `(SELECT auth.uid())` |
| npm dependency installation | Timed out; no packages downloaded |
| `npm run typecheck` | Not run successfully (dependencies unavailable) |
| `npm run build` | Not run successfully (dependencies unavailable) |
| AppMint Android APK runtime | Not tested |

## Live project snapshot (2 Dec 2026)

- 4 confirmed Auth users and 4 active staff profiles.
- 1 active branch and 1 active cluster.
- 1 device record; 0 receipts and 0 sales at the time of the query.
- 23 public tables with RLS enabled.
- 0 private-schema functions executable by `anon` after the grant cleanup.

Counts are a point-in-time operational snapshot, not proof of successful end-to-end workflows.

## Outstanding release gates

1. Enable Supabase leaked-password protection before onboarding more staff.
2. Run authenticated tests for all four roles and verify branch/cluster scope.
3. Test stock receiving, allocation, return, transfer, receipt approval, final sale and duplicate-sale protection using test IMEIs in a staging environment.
4. Test offline vault creation/unlock, queue persistence, reconnect synchronization and conflict handling on the actual Android AppMint APK.
5. Complete `npm install`, `npm run typecheck` and `npm run build` in AppMint or another Node.js environment.

Do not describe this package as production-certified until all release gates pass.
