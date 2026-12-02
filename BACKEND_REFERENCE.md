# NAKS backend reference (connected Supabase project)

## Organizational model

- `profiles`: Auth-linked staff profiles with roles `admin`, `manager`, `team_leader`, `sales_agent` and account status `active` / `disabled`.
- `branches`: branch locations and assigned manager.
- `clusters`: branch-owned clusters with an assigned team leader.
- `agent_assignments`: active/inactive sales-agent-to-cluster assignments.

## Inventory and transactions

- `brands`, `device_models`: device catalogue.
- `devices`: one row per smartphone; unique primary and secondary IMEIs, model, branch, cluster, holder, received date, prices and status.
- `stock_movements`: permanent movement audit.
- `stock_transfers`: agent-to-agent transfer request and acceptance state.
- `receipts`, `receipt_items`, `sales`: sale records and snapshot details.
- `stock_counts`, `stock_count_items`: physical reconciliation.
- `app_links`: admin-managed external sales/application URLs and button colors.
- `app_settings`: retention configuration and other global settings.
- `sales_targets`, `commission_rules`, `commissions`: targets and incentive records.
- `notifications`, `audit_logs`: event notifications and audit history.
- `v_stock_aging`, `v_sales_target_progress`, `v_stock_summary`, `v_sales_daily`, `sales_daily_summary`, `stock_count_discrepancies`: role/RLS-aware reporting views (`security_invoker=true`).
- Private schema support tables: `archived_sold_devices` (expired sold-device snapshots), `device_imeis` (cross-field IMEI uniqueness registry), and `offline_sync_operations` (idempotent operation results).

## Important public RPCs

- `sync_offline_operation(p_operation_id uuid, p_operation_type text, p_payload jsonb)` — idempotent offline action dispatcher.
- `receive_device(...)` — validates IMEIs, model, branch, prices and received date.
- `bulk_receive_devices(p_rows jsonb)` — validates and receives a batch of up to 500 devices in one database transaction.
- `allocate_device(p_device_id, p_agent_id, p_cluster_id)` — checks role, branch, cluster and active agent assignment.
- `finalize_sale(...)` — atomically creates receipt, receipt item and sale, then marks the device sold.
- `request_transfer(...)`, `respond_transfer(...)`, `return_device(...)`, `set_device_condition(...)`.
- `set_sold_device_retention_days(p_days integer)` — Admin-only setting, valid from 1 to 3650 days.
- `get_dashboard_summary()` — `SECURITY INVOKER` JSON summary for the signed-in user's RLS-visible device, sales, ageing, notification and stock-status counts. `anon` execution is revoked; `authenticated` execution is granted.
- `start_stock_count(p_branch_id,p_cluster_id,p_notes)`, `record_stock_count_item(p_count_id,p_device_id,p_counted_status,p_note)`, `close_stock_count(p_count_id)` — server-authorized physical inventory count workflow.
- `stock_aging_thresholds` in `app_settings` — Admin-managed `fresh_days`, `warning_days`, and `aged_days`, read by the stock-ageing dashboard.
- `register_staff_profile(...)` — validates the Admin → Manager → Team Leader → Agent creation hierarchy.

## Server-side functions included

- `create-staff-account`: creates Supabase Auth users server-side, then registers their staff profile through the authenticated RPC; rolls back the Auth user if registration fails.
- `staff-account-action`: disables/enables permitted subordinate accounts and resets passwords, validating caller scope and recording audit logs.

Both deployed functions use JWT verification. Keep all service-role credentials in Supabase secrets only.
