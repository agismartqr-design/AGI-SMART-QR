# NAKS SALES APP – Release test plan

## One-time first administrator setup

1. Confirm the existing bootstrapped Admin profile is active in Supabase Authentication and `public.profiles`. Do not rerun the first-admin bootstrap on the live project unless deliberately rebuilding the initial setup.
3. Sign in as that Admin. Create the first branch, then Managers. Managers create clusters and Team Leaders; Team Leaders create Sales Agents.
4. Confirm the Edge Functions `create-staff-account` and `staff-account-action` are ACTIVE and have JWT verification enabled. The current `create-staff-account` deployment is version 4.
5. Run `scripts/release-smoke-checks.sql` and retain the results with the release record.

## Transaction test (use a staging project first)

1. As a Manager, register a device with IMEI 1 and optional IMEI 2, supplier, purchase price, branch and received date.
2. Import a CSV batch (including a duplicate IMEI and a batch above the 500-row limit); confirm valid batches commit atomically and invalid batches are rejected without partial receiving.
3. Confirm the devices appear as `available`; submit a duplicate IMEI and confirm it is rejected.
4. As an authorized Manager or Team Leader, allocate a device to an active Agent in the appropriate cluster.
5. As the assigned Agent, create a receipt and finalize the sale.
6. Confirm exactly one receipt, one receipt item and one sale exist, and the device status is `sold`.
7. Replay the same operation ID and identical payload; the server should return the original result without creating another sale.
8. Submit a new operation ID for the already-sold device; the server must reject it.
9. Attempt cross-branch allocation, inactive model/branch receipt, cross-cluster transfer and unauthorized account creation; each must be rejected.
10. Verify an agent can see only peers in their own cluster roster and cannot access another branch or team.

## Offline test (use staging data only)

1. Sign in online with a staging staff account and allow the complete workspace refresh to finish. Confirm the UI reports no workspace errors; this creates the encrypted offline vault.
2. Sign out while online, disconnect the device, and cold-start/reload the app. Enter the same email and password used for the online sign-in. Confirm the cached workspace opens without internet.
3. Try an incorrect password and confirm the vault does not unlock. Confirm a first-time account with no vault cannot sign in offline.
4. Queue one receiving action, allocation action, transfer action and sale/receipt draft where the cached stock state permits it.
5. Confirm the queue survives a page reload, remains bound to the creating staff ID and the sale draft is clearly marked as pending—not a final receipt.
6. Attempt to queue a second pending sale for the same device. Confirm the app blocks it and directs the user to the Sync queue.
7. Reconnect. Confirm offline access locks and online sign-in is required before synchronization. Sign in as the original actor.
8. Confirm operations are sent in creation order, successful operations leave the queue, rejected/conflicting operations become blocked with server feedback, and the workspace reloads. Only server-confirmed receipts/sales may be shown as completed.
9. Sign in online, refresh the vault, then test an offline unlock after the 7-day expiry using a test clock or controlled fixture; confirm an expired vault requires online sign-in.
10. Simulate a lost network response and confirm a retry with the original operation ID does not duplicate the transaction. Submit a new operation ID for an already-sold IMEI and confirm the server rejects it.
11. Repeat on the target Android phone inside the actual AppMint APK. Verify IndexedDB, WebCrypto, cached app assets, cold-start offline login and queued sync all work in that WebView.

## Settings centre test

1. Sign in as Admin, Manager, Team Leader and Sales Agent. Confirm each role sees the dedicated Settings shortcut in the side menu.
2. Change dark/light theme and compact layout. Confirm the appearance changes immediately and remains after app reload.
3. Change the start page. Sign out and sign back in; confirm the selected page opens, then repeat with offline unlock.
4. Toggle notification sound and unread bell count. Confirm the top bell count respects the setting and new alerts use a short tone when enabled.
5. Set automatic lock to 5 minutes in a staging/test session. Leave the app idle; confirm the workspace locks but the encrypted offline vault and pending queue remain available for a subsequent unlock.
6. As a non-admin, confirm organization-wide options and sold-device retention controls are not editable.
7. As Admin, require customer phone and ID. Attempt receipts without each field. Confirm the app blocks submission and the server-side finalize_sale function independently rejects a missing required field.
8. Toggle confirmation before sale and verify the confirmation prompt appears/disappears. Toggle offline transactions off, disconnect and confirm new receive/allocate/transfer/sale operations are blocked; re-enable and confirm they can queue offline.
9. Change receipt footer and served-by visibility. Print a confirmed receipt and confirm both settings are applied.
10. Confirm Admin stock ageing and retention controls still save to Supabase and remain unchanged for non-admin users.

## Retention test (staging only)

1. Set a short retention period in Admin → Settings.
2. Create and finalize a test sale, then adjust the test sold timestamp in staging only to exceed the threshold.
3. Run `select private.archive_expired_sold_devices();` as project owner.
4. Confirm the device left active inventory, the private archive contains the device + sales + receipts + receipt items + movement/transfer/count snapshots, `sales` and `receipt_items` remain readable, and audit logs record the archive event.
5. Confirm the IMEI remains reserved in `private.device_imeis` and cannot be reused.
6. Confirm no active receipt, sales, financial report or audit reference is removed by archival; the archived JSON holds the original device relationship snapshots.

## Release gate

Do not release until the Vite production build, TypeScript type-check, real-device PWA/offline tests, role-scope tests, duplicate-sale tests and retention test have all passed in staging. Use an isolated staging project or clearly separated test fixtures for stock-to-sale end-to-end tests; do not create test sales against real business stock. The current preparation environment timed out during npm dependency installation, so the Vite production build is not yet verified. Do not certify release until the build and Android WebView tests pass.
