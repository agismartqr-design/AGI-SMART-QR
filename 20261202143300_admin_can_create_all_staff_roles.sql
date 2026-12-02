CREATE OR REPLACE FUNCTION private.register_staff_profile(
  p_auth_user_id uuid,
  p_role public.naks_role,
  p_display_name text,
  p_contact_email text,
  p_phone text,
  p_branch_id uuid DEFAULT NULL,
  p_cluster_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
  creator_role public.naks_role;
  email_auth text;
BEGIN
  creator_role := private.role_of(uid);
  IF creator_role IS NULL THEN RAISE EXCEPTION 'Active creator account required'; END IF;
  IF NOT (
    (creator_role = 'admin' AND p_role IN ('manager', 'team_leader', 'sales_agent')) OR
    (creator_role = 'manager' AND p_role = 'team_leader') OR
    (creator_role = 'team_leader' AND p_role = 'sales_agent')
  ) THEN RAISE EXCEPTION 'Role hierarchy violation'; END IF;
  IF p_auth_user_id IS NULL OR p_display_name IS NULL OR length(trim(p_display_name)) < 2 THEN
    RAISE EXCEPTION 'Valid Auth user and display name required';
  END IF;
  SELECT email INTO email_auth FROM auth.users WHERE id = p_auth_user_id;
  IF email_auth IS NULL OR lower(email_auth) <> lower(trim(p_contact_email)) THEN
    RAISE EXCEPTION 'Email must match an existing Auth user';
  END IF;
  IF p_role = 'manager' THEN
    IF p_branch_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.branches WHERE id = p_branch_id AND is_active) THEN
      RAISE EXCEPTION 'Admin must choose an active branch';
    END IF;
    IF EXISTS (SELECT 1 FROM public.branches b JOIN public.profiles p ON p.id = b.manager_id
      WHERE b.id = p_branch_id AND p.account_status = 'active') THEN
      RAISE EXCEPTION 'Branch already has an active manager';
    END IF;
  ELSIF p_role = 'team_leader' THEN
    IF p_cluster_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.clusters c JOIN public.branches b ON b.id = c.branch_id
      WHERE c.id = p_cluster_id AND c.is_active AND b.is_active
        AND (creator_role = 'admin' OR b.manager_id = uid)
    ) THEN RAISE EXCEPTION 'Cluster not in creator scope'; END IF;
    IF EXISTS (SELECT 1 FROM public.clusters c JOIN public.profiles p ON p.id = c.team_leader_id
      WHERE c.id = p_cluster_id AND p.account_status = 'active') THEN
      RAISE EXCEPTION 'Cluster already has an active team leader';
    END IF;
  ELSE
    IF p_cluster_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.clusters c JOIN public.branches b ON b.id = c.branch_id
      LEFT JOIN public.profiles leader ON leader.id = c.team_leader_id
      WHERE c.id = p_cluster_id AND c.is_active AND b.is_active
        AND ((creator_role = 'admin' AND leader.account_status = 'active' AND leader.role = 'team_leader')
          OR (creator_role = 'team_leader' AND c.team_leader_id = uid))
    ) THEN RAISE EXCEPTION 'Agent must be assigned to an active cluster with an active team leader'; END IF;
  END IF;
  INSERT INTO public.profiles(id, role, display_name, contact_email, phone, created_by)
    VALUES (p_auth_user_id, p_role, trim(p_display_name), lower(trim(p_contact_email)), nullif(trim(p_phone), ''), uid);
  IF p_role = 'manager' THEN
    UPDATE public.branches SET manager_id = p_auth_user_id WHERE id = p_branch_id;
  ELSIF p_role = 'team_leader' THEN
    UPDATE public.clusters SET team_leader_id = p_auth_user_id WHERE id = p_cluster_id;
  ELSE
    INSERT INTO public.agent_assignments(agent_id, cluster_id, assigned_by) VALUES (p_auth_user_id, p_cluster_id, uid);
  END IF;
  INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, details)
    VALUES (uid, 'staff_profile_registered', 'profile', p_auth_user_id::text,
      jsonb_build_object('role', p_role, 'email', lower(trim(p_contact_email))));
  RETURN p_auth_user_id;
END
$function$;
