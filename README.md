# Migration notes

The NAKS Supabase project was provisioned before this ZIP and its complete base schema is not recorded in this repository. The following incremental migrations target the already-provisioned NAKS project and its existing tables, enums, policies and helper functions:

- `20261202140000_get_dashboard_summary.sql` — dashboard summary function.
- `20261202143300_admin_can_create_all_staff_roles.sql` — permits active Admins to create Managers, Team Leaders and Sales Agents while preserving manager/team-leader role scope and branch/cluster assignment validation.
- `20261202145500_enforce_receipt_customer_rules_from_app_settings.sql` — reads the Admin-controlled `sales_receipt_controls` setting and enforces required customer phone and ID values in the server-side sale finalization function.

The incremental changes were applied to the connected project `uutyxuihhcjjyhccqbpv`. The customer phone/ID enforcement was checked in the deployed function definition; anonymous execution of the public sale finalization function remains denied while authenticated execution remains granted.

Do not apply these incremental migrations to a brand-new Supabase project: their dependencies (existing NAKS schema, tables, views, enums, policies, sequences and helper functions) must already exist. A complete clean-project schema baseline still needs to be exported from the existing project before this ZIP can bootstrap an independent backend.
