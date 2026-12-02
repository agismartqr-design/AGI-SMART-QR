# NAKS SALES APP — 1.8.0

React + TypeScript + Vite client for the NAKS Technologies inventory, stock allocation, receipts, sales, team management and offline workflow. Supabase is the authoritative backend.

## Build

Requirements: Node.js >=22.12 and npm >=10.

```bash
npm install
npm run typecheck
npm run build
```

The production web bundle is written to `dist/`. Do not open the source `index.html` directly. For Android, import this ZIP through AppMint's React/Vite source-build workflow and allow it to run the production build before creating/signing the APK.

## Configuration

`.env.local` supplies the existing Supabase URL and public publishable key. Client builds must never contain a Supabase service-role or secret key. `.env.example` documents the required variable names.

## Offline behavior

- First-time authentication and workspace refresh require internet.
- A successful online login and complete workspace refresh create an encrypted, per-device offline vault.
- Offline unlock is password-derived, uses AES-GCM encryption, and expires after seven days.
- Queued operations are bound to the creating profile and use stable operation IDs for server-side idempotency.
- Only server-confirmed sales are final; rejected operations remain visible in the Sync queue for review.

## Project layout

- `src/main.tsx` — application UI, screens and Supabase workflows.
- `src/offline.ts` — IndexedDB queue and encrypted offline workspace.
- `src/styles.css` — responsive NAKS blue/gold themes and component styling.
- `public/sw.js` — production asset/offline shell caching.
- `supabase/migrations/` — SQL change history for the connected project.
- `scripts/` — first-admin bootstrap and release smoke checks.
- `docs/` — operational and security notes.

## Release status

See `CLEANUP_AUDIT_1.8.0.md`, `RELEASE_REQUIREMENTS.md` and `RELEASE_TEST_PLAN.md`. This source ZIP is not a certified APK. Production compilation and Android WebView/offline end-to-end tests must pass before staff-wide deployment.
