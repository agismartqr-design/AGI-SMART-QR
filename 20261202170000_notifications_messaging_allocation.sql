-- NAKS Sales App v1.6.0
-- Live Supabase project was updated and verified on 2026-12-02.

ALTER TABLE public.devices ALTER COLUMN purchase_price DROP NOT NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE OR REPLACE FUNCTION private.expire_read_notification()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  IF OLD.read_at IS NULL AND NEW.read_at IS NOT NULL THEN
    NEW.expires_at := NEW.read_at + interval '24 hours';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS notifications_set_seen_expiry ON public.notifications;
CREATE TRIGGER notifications_set_seen_expiry BEFORE UPDATE OF read_at ON public.notifications
FOR EACH ROW EXECUTE FUNCTION private.expire_read_notification();
UPDATE public.notifications SET expires_at=read_at + interval '24 hours' WHERE read_at IS NOT NULL AND expires_at IS NULL;

CREATE OR REPLACE FUNCTION private.allocate_device(p_device_id uuid,p_agent_id uuid,p_cluster_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE d public.devices%rowtype; uid uuid:=auth.uid(); role_name public.naks_role; recipient public.profiles%rowtype; cluster public.clusters%rowtype;
BEGIN
 SELECT role INTO role_name FROM public.profiles WHERE id=uid AND account_status='active';
 IF role_name IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
 SELECT * INTO d FROM public.devices WHERE id=p_device_id FOR UPDATE;
 IF NOT FOUND OR d.status NOT IN ('available','returned') THEN RAISE EXCEPTION 'Device not available'; END IF;
 SELECT * INTO cluster FROM public.clusters WHERE id=p_cluster_id AND is_active AND branch_id=d.branch_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Selected active cluster must belong to the device branch'; END IF;
 SELECT * INTO recipient FROM public.profiles WHERE id=p_agent_id AND account_status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'Recipient account is not active'; END IF;
 IF role_name='admin' THEN
   IF recipient.role='team_leader' THEN
     IF cluster.team_leader_id IS DISTINCT FROM p_agent_id THEN RAISE EXCEPTION 'Select the Team Leader assigned to this cluster'; END IF;
   ELSIF recipient.role='sales_agent' THEN
     IF NOT EXISTS(SELECT 1 FROM public.agent_assignments a WHERE a.agent_id=p_agent_id AND a.cluster_id=p_cluster_id AND a.is_active) THEN RAISE EXCEPTION 'Sales Agent must be assigned to the selected cluster'; END IF;
   ELSE RAISE EXCEPTION 'Stock can only be allocated to a Team Leader or Sales Agent'; END IF;
 ELSIF role_name='manager' THEN
   IF NOT private.can_manage_branch(d.branch_id) THEN RAISE EXCEPTION 'Device is outside your managed branch'; END IF;
   IF recipient.role<>'team_leader' OR cluster.team_leader_id IS DISTINCT FROM p_agent_id THEN RAISE EXCEPTION 'Managers may allocate only to Team Leaders assigned to their branch clusters'; END IF;
 ELSIF role_name='team_leader' THEN
   IF NOT private.can_manage_cluster(p_cluster_id) OR recipient.role<>'sales_agent' OR NOT EXISTS(SELECT 1 FROM public.agent_assignments a WHERE a.agent_id=p_agent_id AND a.cluster_id=p_cluster_id AND a.is_active) THEN RAISE EXCEPTION 'Team Leaders may allocate only to Sales Agents in their own cluster'; END IF;
 ELSE RAISE EXCEPTION 'Sales Agents cannot allocate stock'; END IF;
 UPDATE public.devices SET assigned_to=p_agent_id,cluster_id=p_cluster_id,status='allocated',updated_at=now() WHERE id=d.id;
 INSERT INTO public.stock_movements(device_id,movement_type,from_user_id,to_user_id,from_branch_id,to_branch_id,actor_id,reason,imei_snapshot)
 VALUES(d.id,'allocated',d.assigned_to,p_agent_id,d.branch_id,d.branch_id,uid,'Stock allocation',d.imei1);
 INSERT INTO public.notifications(recipient_id,branch_id,event_type,title,message,payload)
 VALUES(p_agent_id,d.branch_id,'stock_allocated','Stock allocated','A device has been allocated to your account: IMEI '||d.imei1,jsonb_build_object('device_id',d.id,'imei1',d.imei1,'cluster_id',p_cluster_id,'allocated_by',uid));
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,branch_id,details)
 VALUES(uid,'stock_allocated','device',d.id::text,d.branch_id,jsonb_build_object('recipient_id',p_agent_id,'recipient_role',recipient.role,'cluster_id',p_cluster_id));
END $$;
GRANT EXECUTE ON FUNCTION private.allocate_device(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.receive_device(
 p_model_id uuid,p_imei1 text,p_imei2 text,p_color text,p_received_date date,p_supplier text,
 p_purchase_price numeric,p_expected_sale_price numeric,p_branch_id uuid,p_delivery_reference text,p_notes text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_id uuid; uid uuid:=auth.uid(); role_name public.naks_role;
BEGIN
 SELECT role INTO role_name FROM public.profiles WHERE id=uid AND account_status='active';
 IF role_name IS NULL OR role_name NOT IN ('admin','manager') OR NOT private.can_access_branch(p_branch_id) THEN RAISE EXCEPTION 'Not authorized to receive stock in this branch'; END IF;
 IF p_imei1 IS NULL OR p_imei1 !~ '^[0-9]{14,16}$' THEN RAISE EXCEPTION 'IMEI 1 must contain 14 to 16 digits'; END IF;
 IF p_imei2 IS NOT NULL AND (p_imei2 !~ '^[0-9]{14,16}$' OR p_imei2=p_imei1) THEN RAISE EXCEPTION 'IMEI 2 must contain 14 to 16 digits and differ from IMEI 1'; END IF;
 IF (p_purchase_price IS NOT NULL AND p_purchase_price<0) OR (p_expected_sale_price IS NOT NULL AND p_expected_sale_price<0) THEN RAISE EXCEPTION 'Prices must be zero or greater'; END IF;
 IF p_received_date IS NULL OR p_received_date>current_date THEN RAISE EXCEPTION 'Received date cannot be in the future'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.device_models WHERE id=p_model_id AND is_active) THEN RAISE EXCEPTION 'Model is missing or inactive'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.branches WHERE id=p_branch_id AND is_active) THEN RAISE EXCEPTION 'Branch is missing or inactive'; END IF;
 INSERT INTO public.devices(model_id,imei1,imei2,color,received_date,supplier,purchase_price,expected_sale_price,branch_id,delivery_reference,notes,received_by,status)
 VALUES(p_model_id,p_imei1,p_imei2,nullif(trim(p_color),''),p_received_date,nullif(trim(p_supplier),''),coalesce(p_purchase_price,0),p_expected_sale_price,p_branch_id,nullif(trim(p_delivery_reference),''),nullif(trim(p_notes),''),uid,'available') RETURNING id INTO v_id;
 INSERT INTO public.stock_movements(device_id,movement_type,to_branch_id,actor_id,reason,imei_snapshot) VALUES(v_id,'received',p_branch_id,uid,p_delivery_reference,p_imei1);
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,branch_id,details) VALUES(uid,'stock_received','device',v_id::text,p_branch_id,jsonb_build_object('imei1',p_imei1,'imei2',p_imei2,'model_id',p_model_id,'purchase_price',p_purchase_price));
 RETURN v_id;
END $$;
GRANT EXECUTE ON FUNCTION private.receive_device(uuid,text,text,text,date,text,numeric,numeric,uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION private.send_workspace_message(
 p_title text,p_message text,p_audience_roles text[],p_branch_ids uuid[] DEFAULT NULL,p_cluster_ids uuid[] DEFAULT NULL
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE uid uuid:=auth.uid(); actor public.profiles%rowtype; inserted_count integer;
BEGIN
 SELECT * INTO actor FROM public.profiles WHERE id=uid AND account_status='active';
 IF NOT FOUND OR actor.role NOT IN ('admin','manager','team_leader') THEN RAISE EXCEPTION 'Not authorized to send workspace messages'; END IF;
 IF length(trim(coalesce(p_title,'')))<2 OR length(trim(coalesce(p_message,'')))<2 THEN RAISE EXCEPTION 'Enter a message title and message'; END IF;
 IF coalesce(array_length(p_audience_roles,1),0)=0 OR EXISTS(SELECT 1 FROM unnest(p_audience_roles) r WHERE r NOT IN ('admin','manager','team_leader','sales_agent')) THEN RAISE EXCEPTION 'Select at least one valid audience role'; END IF;
 IF actor.role='manager' THEN
   IF p_branch_ids IS NULL OR cardinality(p_branch_ids)=0 OR EXISTS(SELECT 1 FROM unnest(p_branch_ids) b WHERE NOT private.can_manage_branch(b)) THEN RAISE EXCEPTION 'Managers must select only their own branch'; END IF;
   IF 'admin'=ANY(p_audience_roles) OR 'manager'=ANY(p_audience_roles) THEN RAISE EXCEPTION 'Managers may target Team Leaders and Sales Agents'; END IF;
 ELSIF actor.role='team_leader' THEN
   IF p_cluster_ids IS NULL OR cardinality(p_cluster_ids)=0 OR EXISTS(SELECT 1 FROM unnest(p_cluster_ids) c WHERE NOT private.can_manage_cluster(c)) THEN RAISE EXCEPTION 'Team Leaders must select their own clusters'; END IF;
   IF p_audience_roles <> ARRAY['sales_agent']::text[] THEN RAISE EXCEPTION 'Team Leaders may message only Sales Agents'; END IF;
 END IF;
 INSERT INTO public.notifications(recipient_id,branch_id,event_type,title,message,payload)
 SELECT DISTINCT ON(p.id) p.id,scope.branch_id,'announcement',trim(p_title),trim(p_message),jsonb_build_object('sender_id',uid,'sender_name',actor.display_name,'audience_roles',p_audience_roles)
 FROM public.profiles p
 LEFT JOIN LATERAL (
   SELECT x.branch_id,x.cluster_id FROM (
     SELECT c.branch_id,c.id AS cluster_id FROM public.clusters c WHERE c.team_leader_id=p.id AND c.is_active
     UNION ALL SELECT c.branch_id,c.id AS cluster_id FROM public.agent_assignments a JOIN public.clusters c ON c.id=a.cluster_id WHERE a.agent_id=p.id AND a.is_active AND c.is_active
     UNION ALL SELECT b.id AS branch_id,NULL::uuid AS cluster_id FROM public.branches b WHERE b.manager_id=p.id AND b.is_active
   ) x LIMIT 1
 ) scope ON true
 WHERE p.account_status='active' AND p.role::text=ANY(p_audience_roles)
 AND ((actor.role='admin' AND (p.role='admin' OR coalesce(cardinality(p_branch_ids),0)=0 OR scope.branch_id=ANY(p_branch_ids))) OR (actor.role='manager' AND scope.branch_id=ANY(p_branch_ids)) OR (actor.role='team_leader' AND scope.cluster_id=ANY(p_cluster_ids)))
 ORDER BY p.id;
 GET DIAGNOSTICS inserted_count=ROW_COUNT;
 IF inserted_count=0 THEN RAISE EXCEPTION 'No active recipients matched that audience'; END IF;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(uid,'workspace_message_sent','notification',gen_random_uuid()::text,jsonb_build_object('recipients',inserted_count,'roles',p_audience_roles));
 RETURN inserted_count;
END $$;
CREATE OR REPLACE FUNCTION public.send_workspace_message(p_title text,p_message text,p_audience_roles text[],p_branch_ids uuid[] DEFAULT NULL,p_cluster_ids uuid[] DEFAULT NULL)
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $$ SELECT private.send_workspace_message($1,$2,$3,$4,$5) $$;
REVOKE ALL ON FUNCTION public.send_workspace_message(text,text,text[],uuid[],uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.send_workspace_message(text,text,text[],uuid[],uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION private.send_workspace_message(text,text,text[],uuid[],uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION private.notify_receipt_request_changes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE manager_id uuid;
BEGIN
 IF TG_OP='INSERT' THEN
   SELECT b.manager_id INTO manager_id FROM public.branches b WHERE b.id=NEW.branch_id;
   IF manager_id IS NOT NULL AND manager_id<>NEW.requested_by THEN
     INSERT INTO public.notifications(recipient_id,branch_id,event_type,title,message,payload)
     VALUES(manager_id,NEW.branch_id,'receipt_pending','Receipt awaiting approval','A receipt request is awaiting your review for IMEI '||coalesce((SELECT imei1 FROM public.devices WHERE id=NEW.device_id),'unavailable'),jsonb_build_object('receipt_request_id',NEW.id,'requester_id',NEW.requested_by));
   END IF;
   RETURN NEW;
 END IF;
 IF OLD.status='pending' AND NEW.status IN ('approved','rejected') THEN
   INSERT INTO public.notifications(recipient_id,branch_id,event_type,title,message,payload)
   VALUES(NEW.requested_by,NEW.branch_id,'receipt_request_'||NEW.status,CASE WHEN NEW.status='approved' THEN 'Receipt approved' ELSE 'Receipt request rejected' END,
     CASE WHEN NEW.status='approved' THEN 'Your receipt has been approved. Receipt number: '||coalesce(NEW.generated_receipt_number,'pending') ELSE 'Your receipt request was rejected. '||coalesce(NEW.rejection_reason,'Please contact your approver.') END,
     jsonb_build_object('receipt_request_id',NEW.id,'receipt_number',NEW.generated_receipt_number));
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS receipt_request_notifications ON public.receipt_requests;
CREATE TRIGGER receipt_request_notifications AFTER INSERT OR UPDATE OF status ON public.receipt_requests FOR EACH ROW EXECUTE FUNCTION private.notify_receipt_request_changes();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['notifications','devices','stock_transfers','receipt_requests','sales'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=t) THEN EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',t); END IF;
 END LOOP;
END $$;
