# NAKS Sales App 1.4.0 — Receipt approval and brand theme

## Receipt workflow
- Sales Agents and Team Leaders complete the receipt form and submit a receipt request to the approval inbox.
- The IMEI remains allocated/available and is not marked sold while a request is pending.
- Managers can review receipt requests for their managed branches and approve or reject them.
- Approval calls the server-side receipt finalization transaction. The official receipt, sale record, stock movement and sold status are committed together.
- Admins can enable Team Leader approval in Settings > Organization-wide controls. When enabled, a Team Leader may approve requests only from Sales Agents in that Team Leader's own cluster.
- Managers retain approval rights regardless of the Team Leader toggle.
- Requesters can track their own pending, approved and rejected requests.

## Security
- Receipt requests are stored in `public.receipt_requests` with RLS enabled.
- Staff cannot directly insert/update request rows through the Data API; submit/review RPCs validate active roles and organizational scope.
- The Team Leader toggle is checked by both the approval RPC and the sale-finalization function. RLS also limits Team Leader access to their cluster and only when the toggle is enabled.
- Anonymous access to the RPCs is revoked.

## Branding
- Updated the signed-in app shell to use the NAKS logo's sapphire/royal blue, electric blue and gold palette.

## Build status
- Source ZIP is structured for AppMint import.
- A production Vite build and Android APK have not been verified in this environment because npm dependencies were not available in the local cache. AppMint must complete dependency installation/build on the phone with internet access.
