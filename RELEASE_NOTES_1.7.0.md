# NAKS Sales App v1.7.0

## Allocation and IMEI visibility
- Allocation now lists devices already allocated to the signed-in Manager or Team Leader, allowing onward allocation from their own stock.
- Allocation page includes a clear "Stock currently allocated to you" register.
- Server-side allocation accepts stock currently assigned to the acting Manager or Team Leader, while preserving the role/branch/cluster restrictions.

## Returns to sender / allocator
- A current holder can return a device to the user who most recently allocated it.
- If the current assignment came from an accepted transfer, the device returns to the transfer sender.
- The original allocator receives a notification; return movement and audit history are recorded.
- If the prior allocator is no longer active or cannot be resolved, the device is returned to unassigned returned stock.

## Inventory deletion requests
- Managers have a Request delete action on each eligible unsold IMEI in the Inventory table.
- A reason is required; the request is sent to Admin for approval and generates an Admin notification.
- Deletion remains approval-gated; sold devices remain protected and audit history is retained.

## UI improvements
- Notification Centre uses responsive notification cards, event labels, clear unread styling and improved text wrapping.
- Every Overview dashboard displays the signed-in role immediately below the Welcome back heading.
- Return action label clarifies that stock is returned to its allocator.

## Backend
- Updated allocation, return-to-allocator and IMEI-deletion-request functions were deployed to the existing Supabase project.
- Anonymous execution of allocation and return functions is denied; authenticated access remains enabled and is role-checked inside the database functions.
