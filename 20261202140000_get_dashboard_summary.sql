-- RLS-respecting dashboard totals. Invoker security is intentional: this RPC
-- reads only rows the signed-in user can already see under table/view RLS.
create or replace function public.get_dashboard_summary()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select jsonb_build_object(
    'stock_on_hand', (select count(*) from public.devices d where d.status not in ('sold'::public.naks_device_status,'lost'::public.naks_device_status,'stolen'::public.naks_device_status,'damaged'::public.naks_device_status)),
    'available_stock', (select count(*) from public.devices d where d.status = 'available'::public.naks_device_status),
    'allocated_stock', (select count(*) from public.devices d where d.status = 'allocated'::public.naks_device_status),
    'sold_this_month', (select count(*) from public.sales s where s.sold_at >= date_trunc('month', now())),
    'revenue_this_month', (select coalesce(sum(s.sold_price), 0) from public.sales s where s.sold_at >= date_trunc('month', now())),
    'fresh_stock', (select count(*) from public.v_stock_aging a where a.aging_bucket = 'fresh' and a.status not in ('lost'::public.naks_device_status,'stolen'::public.naks_device_status,'damaged'::public.naks_device_status)),
    'warning_stock', (select count(*) from public.v_stock_aging a where a.aging_bucket = 'warning' and a.status not in ('lost'::public.naks_device_status,'stolen'::public.naks_device_status,'damaged'::public.naks_device_status)),
    'aged_stock', (select count(*) from public.v_stock_aging a where a.aging_bucket = 'aged' and a.status not in ('lost'::public.naks_device_status,'stolen'::public.naks_device_status,'damaged'::public.naks_device_status)),
    'critical_stock', (select count(*) from public.v_stock_aging a where a.aging_bucket = 'critical' and a.status not in ('lost'::public.naks_device_status,'stolen'::public.naks_device_status,'damaged'::public.naks_device_status)),
    'unread_notifications', (select count(*) from public.notifications n where n.recipient_id = (select auth.uid()) and n.read_at is null),
    'stock_by_status', (select coalesce(jsonb_object_agg(x.status,x.total),'{}'::jsonb) from (select d.status::text as status,count(*) as total from public.devices d group by d.status) x)
  );
$function$;

revoke all on function public.get_dashboard_summary() from public;
revoke all on function public.get_dashboard_summary() from anon;
grant execute on function public.get_dashboard_summary() to authenticated;
