# NAKS Sales App 1.5.0

- Simplified the login panel: removed the staff silhouette, STAFF LOGIN heading and account-creation/public-registration note. Offline unlock remains available under the shorter OFFLINE UNLOCK label.
- Replaced the dashboard server-connectivity banner with a persistent workspace search field for IMEI/device, staff and receipt lookups.
- Reworked receipt entry to match the supplied mobile reference: receipt/date row, customer name, phone/ID row, item description selector, quantity/unit price row, IMEI field and served-by field.
- Added Admin/Manager staff-account deletion UI backed by the protected `delete-staff-account` Edge Function. Existing suspend/enable action remains available.
- Added Manager IMEI deletion requests and Admin-only approval/rejection. Sold IMEIs are protected; approved removal keeps linked receipt and movement history snapshots.
- Added the database migration for IMEI deletion requests and supporting authorization functions.

Build note: this archive contains the React/Vite source project for AppMint to compile. A production Vite build could not be completed in this environment because npm dependency installation timed out. Validate the Android build and the live role workflows before distributing the APK.
