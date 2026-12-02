# Release 1.3.0 — 2 December 2026

## Settings centre
- Added a dedicated Settings shortcut in the lower section of the side menu for Admin, Manager, Team Leader and Sales Agent roles.
- Added device-local dark/light theme, compact layout, start page, camera-first/manual-first IMEI entry, notification sound, unread bell badge and inactivity auto-lock preferences.
- Auto-lock keeps the encrypted offline vault and pending synchronization queue on the device.
- Added Admin-only organization controls for required customer phone/ID, sale confirmation, offline transaction queueing, receipt served-by line and receipt footer text.
- Applied customer phone and ID requirements in the sale form and the server-side sale finalization function.
- The offline transaction setting blocks new offline queue operations when disabled.
- Added settings sections for stock aging thresholds and sold-device retention, plus connection and offline data-protection information.

## Backend
- Deployed migration `enforce_receipt_customer_rules_from_app_settings` to `uutyxuihhcjjyhccqbpv`.
- Sales finalization now checks the organization settings for required customer phone and ID before creating the receipt/sale and marking the device sold.

## Verification
- React TSX transpile/syntax diagnostics: passed.
- ZIP integrity: checked in release packaging.
- Full `npm run build` was not verified because dependency installation timed out in the packaging environment. Android/AppMint behavior still requires device testing.
