-- Manager-submitted IMEI deletion requests; Admin-only approval.
CREATE TABLE IF NOT EXISTS public.imei_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid REFERENCES public.devices(id) ON DELETE SET NULL,
  imei1_snapshot text NOT NULL,
  requested_by uuid NOT NULL REFERENCES public.profiles(id),
  branch_id uuid NOT NULL REFERENCES public.branches(id),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imei_deletion_requests_status_idx ON public.imei_deletion_requests(status,created_at DESC);
ALTER TABLE public.imei_deletion_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipt_requests ALTER COLUMN device_id DROP NOT NULL;
ALTER TABLE public.receipt_requests DROP CONSTRAINT IF EXISTS receipt_requests_device_id_fkey;
ALTER TABLE public.receipt_requests ADD CONSTRAINT receipt_requests_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.devices(id) ON DELETE SET NULL;
DROP POLICY IF EXISTS imei_deletion_requests_read ON public.imei_deletion_requests;
CREATE POLICY imei_deletion_requests_read ON public.imei_deletion_requests FOR SELECT TO authenticated
USING (private.is_admin() OR requested_by=auth.uid() OR private.can_manage_branch(branch_id));

CREATE OR REPLACE FUNCTION private.request_imei_deletion(p_device_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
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
 INSERT INTO public.imei_deletion_requests(device_id,imei1_snapshot,requested_by,branch_id,reason) VALUES(d.id,d.imei1,uid,d.branch_id,trim(p_reason)) RETURNING id INTO rid;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,branch_id,details) VALUES(uid,'imei_deletion_requested','device',d.id::text,d.branch_id,jsonb_build_object('imei1',d.imei1,'reason',p_reason));
 RETURN rid;
END $fn$;

CREATE OR REPLACE FUNCTION private.review_imei_deletion(p_request_id uuid,p_decision text,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE uid uuid:=auth.uid(); prof public.profiles%rowtype; req public.imei_deletion_requests%rowtype; d public.devices%rowtype;
BEGIN
 SELECT * INTO prof FROM public.profiles WHERE id=uid AND account_status='active';
 IF NOT FOUND OR prof.role<>'admin' THEN RAISE EXCEPTION 'Only an active Admin can review IMEI deletion requests'; END IF;
 SELECT * INTO req FROM public.imei_deletion_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR req.status<>'pending' THEN RAISE EXCEPTION 'Deletion request is no longer pending'; END IF;
 IF p_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'Decision must be approve or reject'; END IF;
 IF p_decision='reject' THEN
   UPDATE public.imei_deletion_requests SET status='rejected',reviewed_by=uid,reviewed_at=now(),review_note=nullif(trim(p_note),'') WHERE id=p_request_id;
   INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,branch_id,details) VALUES(uid,'imei_deletion_rejected','imei_deletion_request',p_request_id::text,req.branch_id,jsonb_build_object('imei1',req.imei1_snapshot,'note',p_note));
   RETURN jsonb_build_object('status','rejected','imei1',req.imei1_snapshot);
 END IF;
 IF req.device_id IS NULL THEN RAISE EXCEPTION 'The device record no longer exists'; END IF;
 SELECT * INTO d FROM public.devices WHERE id=req.device_id FOR UPDATE;
 IF NOT FOUND OR d.status::text='sold' THEN RAISE EXCEPTION 'Device no longer exists or is sold; deletion blocked'; END IF;
 IF EXISTS(SELECT 1 FROM public.receipt_requests WHERE device_id=d.id AND status='pending') THEN RAISE EXCEPTION 'A pending receipt request exists for this IMEI'; END IF;
 DELETE FROM public.devices WHERE id=d.id;
 UPDATE public.imei_deletion_requests SET status='approved',device_id=NULL,reviewed_by=uid,reviewed_at=now(),review_note=nullif(trim(p_note),'') WHERE id=p_request_id;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,branch_id,details) VALUES(uid,'imei_deletion_approved','imei_deletion_request',p_request_id::text,req.branch_id,jsonb_build_object('imei1',req.imei1_snapshot,'requested_by',req.requested_by,'note',p_note));
 RETURN jsonb_build_object('status','approved','imei1',req.imei1_snapshot);
END $fn$;

CREATE OR REPLACE FUNCTION public.request_imei_deletion(p_device_id uuid,p_reason text) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $fn$ SELECT private.request_imei_deletion($1,$2) $fn$;
CREATE OR REPLACE FUNCTION public.review_imei_deletion(p_request_id uuid,p_decision text,p_note text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path TO '' AS $fn$ SELECT private.review_imei_deletion($1,$2,$3) $fn$;
REVOKE ALL ON FUNCTION public.request_imei_deletion(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.review_imei_deletion(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_imei_deletion(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_imei_deletion(uuid,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.request_imei_deletion(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.review_imei_deletion(uuid,text,text) TO authenticated;
