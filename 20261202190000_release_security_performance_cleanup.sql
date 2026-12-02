-- NAKS Sales App v1.8.0: tighten internal function grants and cover foreign keys.
-- Applied to the connected Supabase project and verified after execution.

-- Trigger-only functions do not need direct API execution privileges.
REVOKE ALL ON FUNCTION private.expire_read_notification() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.notify_receipt_request_changes() FROM PUBLIC, anon;

-- These private functions are reached through authenticated public RPC wrappers.
REVOKE ALL ON FUNCTION private.request_imei_deletion(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.review_imei_deletion(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.send_workspace_message(text, text, text[], uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.request_imei_deletion(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.review_imei_deletion(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION private.send_workspace_message(text, text, text[], uuid[], uuid[]) TO authenticated;

-- Avoid per-row auth.uid() evaluation in the request visibility policy.
DROP POLICY IF EXISTS imei_deletion_requests_read ON public.imei_deletion_requests;
CREATE POLICY imei_deletion_requests_read ON public.imei_deletion_requests
FOR SELECT TO authenticated
USING (
  private.is_admin()
  OR requested_by = (SELECT auth.uid())
  OR private.can_manage_branch(branch_id)
);

-- Cover foreign-key columns flagged by the Supabase performance advisor.
CREATE INDEX IF NOT EXISTS device_imeis_device_id_idx
  ON private.device_imeis(device_id);
CREATE INDEX IF NOT EXISTS imei_deletion_requests_branch_id_idx
  ON public.imei_deletion_requests(branch_id);
CREATE INDEX IF NOT EXISTS imei_deletion_requests_device_id_idx
  ON public.imei_deletion_requests(device_id);
CREATE INDEX IF NOT EXISTS imei_deletion_requests_requested_by_idx
  ON public.imei_deletion_requests(requested_by);
CREATE INDEX IF NOT EXISTS imei_deletion_requests_reviewed_by_idx
  ON public.imei_deletion_requests(reviewed_by);
CREATE INDEX IF NOT EXISTS receipt_requests_approved_by_idx
  ON public.receipt_requests(approved_by);
CREATE INDEX IF NOT EXISTS receipt_requests_cluster_id_idx
  ON public.receipt_requests(cluster_id);
CREATE INDEX IF NOT EXISTS receipt_requests_device_id_idx
  ON public.receipt_requests(device_id);
