CREATE OR REPLACE FUNCTION private.finalize_sale(
  p_device_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_reference text,
  p_payment_method public.naks_payment_method,
  p_payment_reference text,
  p_selling_price numeric,
  p_notes text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  d public.devices%rowtype;
  v_uid uuid := auth.uid();
  v_role public.naks_role;
  v_receipt_id uuid;
  v_receipt_no text;
  v_brand text;
  v_model text;
  v_variant text;
  v_controls jsonb := '{}'::jsonb;
BEGIN
  SELECT role INTO v_role FROM public.profiles
  WHERE id = v_uid AND account_status = 'active';
  IF v_role IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;

  SELECT value INTO v_controls FROM public.app_settings WHERE key = 'sales_receipt_controls';
  v_controls := coalesce(v_controls, '{}'::jsonb);
  IF coalesce((v_controls->>'requireCustomerPhone')::boolean, false)
     AND nullif(trim(p_customer_phone), '') IS NULL THEN
    RAISE EXCEPTION 'Customer phone is required by the administrator';
  END IF;
  IF coalesce((v_controls->>'requireCustomerId')::boolean, false)
     AND nullif(trim(p_customer_reference), '') IS NULL THEN
    RAISE EXCEPTION 'Customer ID is required by the administrator';
  END IF;

  SELECT * INTO d FROM public.devices WHERE id = p_device_id FOR UPDATE;
  IF NOT FOUND OR d.status NOT IN ('allocated', 'available') THEN
    RAISE EXCEPTION 'Device not sellable or already sold';
  END IF;
  IF NOT (
    private.can_manage_branch(d.branch_id)
    OR (d.status = 'allocated' AND d.assigned_to IS NOT NULL AND d.assigned_to = v_uid)
  ) THEN RAISE EXCEPTION 'Not authorized to sell this device'; END IF;
  IF p_selling_price IS NULL OR p_selling_price < 0
     OR p_customer_name IS NULL OR length(trim(p_customer_name)) < 2 THEN
    RAISE EXCEPTION 'Invalid customer or price';
  END IF;

  SELECT b.name, m.model_name, m.variant INTO v_brand, v_model, v_variant
  FROM public.device_models m JOIN public.brands b ON b.id = m.brand_id
  WHERE m.id = d.model_id;
  v_receipt_no := 'NAKS-' || to_char(now(), 'YYYYMMDD') || '-' ||
    lpad(nextval('public.naks_receipt_seq')::text, 6, '0');

  INSERT INTO public.receipts(
    receipt_number, branch_id, cluster_id, generated_by, customer_name, customer_phone,
    customer_id_reference, payment_method, payment_reference, subtotal, total, notes
  ) VALUES (
    v_receipt_no, d.branch_id, d.cluster_id, v_uid, trim(p_customer_name), p_customer_phone,
    p_customer_reference, p_payment_method, p_payment_reference, p_selling_price, p_selling_price, p_notes
  ) RETURNING id INTO v_receipt_id;
  INSERT INTO public.receipt_items(
    receipt_id, device_id, imei1_snapshot, imei2_snapshot, brand_snapshot, model_snapshot,
    variant_snapshot, color_snapshot, unit_price
  ) VALUES (
    v_receipt_id, d.id, d.imei1, d.imei2, v_brand, v_model, v_variant, d.color, p_selling_price
  );
  INSERT INTO public.sales(
    receipt_id, device_id, sold_by, branch_id, cluster_id, sold_price, sold_at,
    device_imei_snapshot, device_model_snapshot
  ) VALUES (
    v_receipt_id, d.id, v_uid, d.branch_id, d.cluster_id, p_selling_price, now(),
    d.imei1, concat_ws(' ', v_brand, v_model, v_variant)
  );
  UPDATE public.devices SET status = 'sold', assigned_to = NULL, updated_at = now() WHERE id = d.id;
  INSERT INTO public.stock_movements(
    device_id, movement_type, from_user_id, from_branch_id, actor_id, reference_id, reason, imei_snapshot
  ) VALUES (d.id, 'sold', d.assigned_to, d.branch_id, v_uid, v_receipt_id, v_receipt_no, d.imei1);
  INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, branch_id, details)
  VALUES (v_uid, 'sale_finalized', 'receipt', v_receipt_id::text, d.branch_id,
    jsonb_build_object('receipt_no', v_receipt_no, 'device_id', d.id, 'imei1', d.imei1, 'price', p_selling_price));
  RETURN v_receipt_no;
END
$function$;
