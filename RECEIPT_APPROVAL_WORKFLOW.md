# Receipt approval workflow (v1.4.0)

## Roles
- Sales Agent: fills the customer/device receipt form and submits a request. They can track their own request status. They cannot generate the official receipt through this workflow.
- Team Leader: fills and submits their own receipt requests. If Admin enables the Team Leader approval toggle, the Team Leader can also approve requests submitted by Sales Agents in their own cluster only.
- Manager: reviews receipt requests in managed branches and approves/rejects them. Approval generates the official receipt.
- Admin: can review requests across the organization and controls whether Team Leaders may approve Sales Agent requests.

## Transaction guarantees
A request has `pending`, `approved` or `rejected` status. Submitting a request does not mark the device sold. Approval runs the existing `private.finalize_sale` transaction; receipt, receipt item, sale, stock movement and sold status are committed together. A failed sale-finalization rolls back the approval update.

## Security
`public.receipt_requests` has RLS enabled. The Data API grants authenticated users SELECT only; direct client INSERT/UPDATE is not granted. Submission and review go through authenticated RPCs that check active profiles, role, branch/cluster scope, device allocation, request status and Admin's Team Leader approval setting. Anonymous execution is revoked. Team Leader SELECT visibility is disabled when the Admin toggle is off.

## Admin setting
Settings → Organization-wide controls → “Allow Team Leaders to approve Sales Agent receipts”. Default is off. Managers retain approval authority regardless of this setting.

## Live project
The connected NAKS Supabase project has been updated and verified for table presence, RLS policy, authenticated RPC grants, anonymous RPC denial, and server-side Team Leader toggle checks. A security advisor still reports leaked-password protection disabled; this is an existing Auth setting and should be enabled in Supabase Auth settings.
