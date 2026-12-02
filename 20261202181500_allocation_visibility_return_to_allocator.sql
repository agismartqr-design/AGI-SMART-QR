-- NAKS Sales App v1.7.0
-- Team Leaders can reallocate devices assigned to them; returns go to the original allocator.
-- Managers can request IMEI deletion directly from the Inventory table; Admins are notified.

CREATE OR REPLACE FUNCTION private.allocate_device(p_device_id uuid,p_agent_id uuid,p_cluster_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE d public.devices%rowtype; uid uuid:=auth.uid(); role_name public.naks_role; recipient public.profiles%rowtype; cluster public.clusters%rowtype;
BEGIN
 SELECT role INTO role_name FROM public.profiles WHERE id=uid AND account_status='active';
 IF role_name IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
 SELECT * INTO d FROM public.devices WHERE id=p_device_id FOR UPDATE;
 IF NOT FOUND OR NOT (d.status IN ('available','returned') OR (d.status='allocated' AND d.assigned_to=uid)) THEN RAISE EXCEPTION 'Device is not available to you for allocation'; END IF;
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
 VALUES(p_agent_id,d.branch_id,'stock_allocated','Stock allocated','A device has been allocated to your account: IMEI '||d.imei1,
   jsonb_build_object('device_id',d.id,'imei1',d.imei1,'cluster_id',p_cluster_id,'allocated_by',uid));
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,branch_id,details)
 VALUES(uid,'stock_allocated','device',d.id::text,d.branch_id,jsonb_build_object('recipient_id',p_agent_id,'recipient_role',recipient.role,'cluster_id',p_cluster_id,'previous_holder',d.assigned_to));
END $$;

CREATE OR REPLACE FUNCTION private.return_device(p_device_id uuid,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE d public.devices%rowtype; uid uuid:=auth.uid(); last_allocator uuid;
BEGIN
 IF private.role_of(uid) IS NULL THEN RAISE EXCEPTION 'Active account required'; END IF;
 SELECT * INTO d FROM public.devices WHERE id=p_device_id FOR UPDATE;
 IF NOT FOUND OR d.status NOT IN ('allocated','transfer_pending') THEN RAISE EXCEPTION 'Device cannot be returned'; END IF;
 IF d.assigned_to IS DISTINCT FROM uid THEN RAISE EXCEPTION 'Only the current holder can return this device to its allocator'; END IF;
 IF EXISTS(SELECT 1 FROM public.stock_transfers WHERE device_id=d.id AND status='pending') THEN UPDATE public.stock_transfers SET status='cancelled' WHERE device_id=d.id AND status='pending'; END IF;
 SELECT sm.from_user_id INTO last_allocator FROM public.stock_movements sm
 WHERE sm.device_id=d.id AND sm.movement_type='transfer_accepted' AND sm.to_user_id=d.assigned_to ORDER BY sm.created_at DESC LIMIT 1;
 IF last_allocator IS NULL THEN
   SELECT sm.actor_id INTO last_allocator FROM public.stock_movements sm
   WHERE sm.device_id=d.id AND sm.movement_type='allocated' AND sm.to_user_id=d.assigned_to ORDER BY sm.created_at DESC LIMIT 1;
 END IF;
 IF last_allocator IS NOT NULL AND EXISTS(SELECT 1 FROM public.profiles WHERE id=last_allocator AND account_status='active') THEN
   UPDATE public.devices SET assigned_to=last_allocator,cluster_id=d.cluster_id,status='allocated',updated_at=now() WHERE id=d.id;
   INSERT INTO public.notifications(recipient_id,branch_id,event_type,title,message,payload)
   VALUES(last_allocator,d.branch_id,'stock_returned','Stock returned to you','IMEI '||d.imei1||' has been returned by its current holder.',
     jsonb_build_object('device_id',d.id,'imei1',d.imei1,'returned_by',uid,'reason',p_reason));
 ELSE
   UPDATE public.devices SET assigned_to=NULL,cluster_id=d.cluster_id,status='returned',updated_at=now() WHERE id=d.id;
 END IF;
 INSERT INTO public.stock_movements(device_id,movement_type,from_user_id,to_user_id,from_branch_id,to_branch_id,actor_id,reason,imei_snapshot)
 VALUES(d.id,'returned',uid,last_allocator,d.branch_id,d.branch_id,uid,coalesce(p_reason,'Returned to allocator'),d.imei1);
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,branch_id,details)
 VALUES(uid,'device_returned','device',d.id::text,d.branch_id,jsonb_build_object('reason',p_reason,'returned_to_allocator',last_allocator));
END $$;

CREATE OR REPLACE FUNCTION private.request_imei_deletion(p_device_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE uid uuid:=auth.uid(); prof public.profiles%rowtype; d public.devices%rowtype; rid uuid;
BEGIN
 SELECT * INTO prof FROM public.profiles WHERE id=uid AND account_status='active';
 IF NOT FOUND OR prof.role<>'manager' THEN RAISE EXCEPTION 'Only an active Manager may request IMEI deletion'; END IF;
 SELECT * INTO d FROM public.devices WHERE id=p_device_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'IMEI record not found'; END IF;
 IF NOT private.can_manage_branch(d.branch_id) THEN RAISE EXCEPTION 'IMEI is outside your branch'; END IF;
 IF d.status::text='sold' THEN RAISE EXCEPTION 'Sold IMEI records cannot be deleted'; END IF;
 IF length(trim(coalesce(p_reason,'')))<5 THEN RAISE EXCEPTION 'Provide a reason of at least five characters'; END IF;
 IF EXISTS(SELECT 1 FROM public.imei_deletion_requests WHERE device_id=d.id AND status='pending') THEN RAISE EXCEPTION 'A deletion request is already pending for this IMEI'; END IF;
 INSERT INTO public.imei_deletion_requests(device_id,imei1_snapshot,requested_by,branch_id,reason)
 VALUES(d.id,d.imei1,uid,d.branch_id,trim(p_reason)) RETURNING id INTO rid;
 INSERT INTO public.notifications(recipient_id,branch_id,event_type,title,message,payload)
 SELECT p.id,d.branch_id,'imei_deletion_pending','IMEI deletion awaiting approval',
   'Manager '||prof.display_name||' requested deletion of IMEI '||d.imei1||'. Reason: '||trim(p_reason),
   jsonb_build_object('request_id',rid,'device_id',d.id,'imei1',d.imei1,'requested_by',uid)
 FROM public.profiles p WHERE p.role='admin' AND p.account_status='active';
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,branch_id,details)
 VALUES(uid,'imei_deletion_requested','device',d.id::text,d.branch_id,jsonb_build_object('imei1',d.imei1,'reason',p_reason,'request_id',rid));
 RETURN rid;
END $$;

REVOKE ALL ON FUNCTION public.allocate_device(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.allocate_device(uuid,uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.return_device(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.return_device(uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.request_imei_deletion(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_imei_deletion(uuid,text) TO authenticated;
