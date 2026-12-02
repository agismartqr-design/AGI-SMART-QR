-- NAKS SALES APP release smoke checks (read only).
-- Run from Supabase SQL Editor as project owner after deploying schema changes.
-- This does not create users, branches, inventory, receipts, sales, or sample data.

-- 1) Public tables must all have row-level security enabled.
select
  count(*) filter (where not c.relrowsecurity) as public_tables_without_rls,
  count(*) as public_base_tables
from pg_tables t
join pg_class c on c.relname = t.tablename
join pg_namespace n on n.oid = c.relnamespace
where t.schemaname = 'public' and n.nspname = 'public';

-- 2) No anonymous role should be able to execute any function in public/private.
select n.nspname as schema_name, p.proname, pg_get_function_identity_arguments(p.oid) as arguments
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public','private')
  and has_function_privilege('anon', p.oid, 'EXECUTE')
order by n.nspname, p.proname;

-- 3) Confirm core transaction RPCs and their grants.
select
  proname,
  has_function_privilege('anon', oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', oid, 'EXECUTE') as signed_in_can_execute
from pg_proc
where oid in (
  'public.register_staff_profile(uuid,public.naks_role,text,text,text,uuid,uuid)'::regprocedure,
  'public.sync_offline_operation(uuid,text,jsonb)'::regprocedure,
  'public.set_sold_device_retention_days(integer)'::regprocedure,
  'public.receive_device(uuid,text,text,text,date,text,numeric,numeric,uuid,text,text)'::regprocedure,
  'public.allocate_device(uuid,uuid,uuid)'::regprocedure,
  'public.finalize_sale(uuid,text,text,text,public.naks_payment_method,text,numeric,text)'::regprocedure,
  'public.get_dashboard_summary()'::regprocedure,
  'public.bulk_receive_devices(jsonb)'::regprocedure,
  'public.start_stock_count(uuid,uuid,text)'::regprocedure,
  'public.record_stock_count_item(uuid,uuid,text,text)'::regprocedure,
  'public.close_stock_count(uuid)'::regprocedure
)
order by proname;

-- 4) IMEI uniqueness is enforced across both IMEI fields, including archived devices.
select
  to_regclass('private.device_imeis') is not null as imei_registry_exists,
  (select count(*) from private.device_imeis) as imei_registry_rows,
  (select count(*) from pg_trigger where tgrelid='public.devices'::regclass and not tgisinternal and tgname in ('devices_imei_immutable','devices_register_imeis')) as imei_triggers;

-- 5) Sold-device retention configuration and scheduled cleanup.
select key, value, updated_at
from public.app_settings
where key = 'sold_device_retention_days';

select jobid, jobname, schedule, command
from cron.job
where jobname = 'naks-sold-device-archive';

-- 6) Current data readiness. A zero count is expected for a new project, but it
-- means the full staff-to-sale workflow cannot be tested until first admin setup.
select
  (select count(*) from auth.users) as auth_users,
  (select count(*) from public.profiles) as staff_profiles,
  (select count(*) from public.branches) as branches,
  (select count(*) from public.clusters) as clusters,
  (select count(*) from public.devices) as devices,
  (select count(*) from public.receipts) as receipts,
  (select count(*) from public.sales) as sales;

-- 7) Verify the archive function exists without executing it. The archive
-- runner mutates inventory/archive tables and must only be run in the dedicated
-- staging retention test after preparing test records.
select to_regprocedure('private.archive_expired_sold_devices()') is not null as archive_function_exists;
