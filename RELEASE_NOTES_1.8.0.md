# NAKS Sales App 1.8.0 — cleanup and release audit

## Source cleanup
- Removed three unused Lucide imports.
- Removed the unused IndexedDB `unblockOperation` helper.
- Kept transaction queue IDs, encrypted offline vault, and existing operation ordering unchanged.
- Kept the existing component boundaries and styling cascade intact to avoid risky large-scale rewrites before a successful production build.
- Updated the package version and phone import instructions.

## Supabase hardening
- Revoked direct `PUBLIC`/`anon` execution on internal notification trigger functions and the private IMEI-deletion/message functions.
- Retained authenticated execution only where the public authenticated RPC wrappers require it.
- Updated the IMEI deletion request read policy to use a scalar `(SELECT auth.uid())` expression.
- Added indexes for the eight foreign-key columns flagged by the Supabase performance advisor.

## Validation performed
- TypeScript/TSX transpile syntax check: passed for `src/main.tsx` and `src/offline.ts`.
- ZIP archive integrity: passed.
- Supabase live query: 23 public tables with RLS enabled; zero private-schema functions executable by `anon` after hardening.
- Supabase Security Advisor: leaked-password protection remains the outstanding warning.
- Supabase Health Advisor: no findings.
- Supabase Performance Advisor: foreign-key and RLS init-plan findings addressed; unused-index information findings were not removed because they may be workload-dependent.

## Not certified
- `npm install` timed out while reaching the package registry. No production Vite build or full TypeScript typecheck could therefore be completed in this environment.
- No Android AppMint APK runtime test was performed.
- Role-based end-to-end stock, transfer, receipt, sale, and offline tests remain release gates. The live project currently has sample/configuration records, but no completed sales or receipts to validate the complete lifecycle.
