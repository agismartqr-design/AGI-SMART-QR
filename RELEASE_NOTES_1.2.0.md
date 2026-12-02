# Release 1.2.0 — 2 December 2026

- Receipt rendering updated to NAKS Technologies sample layout: receipt number/date, customer details, item/quantity/price, IMEI, UGX gross total, served-by and thank-you footer.
- Added ZXing multi-format camera barcode scanning for IMEI 1, with manual and hardware scanner fallback.
- Added Sold IMEI register that only includes server-confirmed sale records.
- Added notification bell with unread counter in the top bar.
- Added Admin Device Catalogue for brand and model constants.
- Enabled Admin creation of all non-admin staff roles in both UI and protected Supabase backend. Manager → Team Leader and Team Leader → Sales Agent restrictions remain enforced.

This is a source package for AppMint. The Android build has not been runtime-tested.
