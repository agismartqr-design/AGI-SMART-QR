import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json" },
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "POST required" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    if (!url || !service || !anon) return reply({ error: "Server authentication configuration is missing" }, 500);

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return reply({ error: "Authentication required" }, 401);
    const callerClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await callerClient.auth.getUser(token);
    if (userError || !userData.user) return reply({ error: "Invalid session" }, 401);

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: caller, error: callerError } = await admin.from("profiles")
      .select("id,role,account_status").eq("id", userData.user.id).single();
    if (callerError || !caller || caller.account_status !== "active") return reply({ error: "Active account required" }, 403);

    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "Invalid request body" }, 400);
    const action = String(body.action ?? "");
    const targetId = String(body.user_id ?? "");
    if (!targetId || !["disable", "enable", "reset_password"].includes(action)) return reply({ error: "Invalid action or user id" }, 400);

    const { data: target, error: targetError } = await admin.from("profiles")
      .select("id,role,account_status").eq("id", targetId).single();
    if (targetError || !target) return reply({ error: "Target user not found" }, 404);

    const allowed = (caller.role === "admin" && target.role !== "admin") ||
      (caller.role === "manager" && ["team_leader", "sales_agent"].includes(target.role)) ||
      (caller.role === "team_leader" && target.role === "sales_agent");
    if (!allowed) return reply({ error: "Role hierarchy does not permit this action" }, 403);

    if (caller.role !== "admin") {
      let branchManagerId: string | null = null;
      let clusterLeaderId: string | null = null;
      if (target.role === "team_leader") {
        const { data: cluster } = await admin.from("clusters").select("branch_id")
          .eq("team_leader_id", targetId).limit(1).maybeSingle();
        if (!cluster) return reply({ error: "Team leader has no assigned cluster" }, 403);
        const { data: branch } = await admin.from("branches").select("manager_id").eq("id", cluster.branch_id).single();
        branchManagerId = branch?.manager_id ?? null;
      } else {
        const { data: assignment } = await admin.from("agent_assignments").select("cluster_id")
          .eq("agent_id", targetId).eq("is_active", true).limit(1).maybeSingle();
        if (!assignment) return reply({ error: "Agent has no active cluster assignment" }, 403);
        const { data: cluster } = await admin.from("clusters").select("branch_id,team_leader_id")
          .eq("id", assignment.cluster_id).single();
        if (!cluster) return reply({ error: "Agent cluster not found" }, 403);
        clusterLeaderId = cluster.team_leader_id ?? null;
        const { data: branch } = await admin.from("branches").select("manager_id").eq("id", cluster.branch_id).single();
        branchManagerId = branch?.manager_id ?? null;
      }
      if (caller.role === "manager" && branchManagerId !== caller.id) return reply({ error: "Target outside your branch" }, 403);
      if (caller.role === "team_leader" && clusterLeaderId !== caller.id) return reply({ error: "Target outside your cluster" }, 403);
    }

    if (action === "reset_password") {
      const password = String(body.password ?? "");
      if (password.length < 12 || password.length > 128 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
        return reply({ error: "Password must be at least 12 characters and include uppercase, lowercase and a number" }, 400);
      }
      const { error } = await admin.auth.admin.updateUserById(targetId, { password });
      if (error) return reply({ error: error.message }, 400);
      const { error: auditError } = await admin.from("audit_logs").insert({
        actor_id: caller.id, action: "staff_password_reset", entity_type: "profile", entity_id: targetId,
        details: { target_role: target.role },
      });
      if (auditError) return reply({ ok: true, message: "Password updated; audit logging needs administrator review", audit_warning: auditError.message });
      return reply({ ok: true, message: "Password updated." });
    }

    const nextStatus = action === "disable" ? "disabled" : "active";
    if (target.account_status === nextStatus) return reply({ ok: true, message: `Account is already ${nextStatus}.` });

    const { error: authChange } = await admin.auth.admin.updateUserById(targetId, {
      ban_duration: action === "disable" ? "876000h" : "none",
    });
    if (authChange) return reply({ error: authChange.message }, 400);

    const { error: profileChange } = await admin.from("profiles")
      .update({ account_status: nextStatus, updated_at: new Date().toISOString() }).eq("id", targetId);
    if (profileChange) {
      await admin.auth.admin.updateUserById(targetId, { ban_duration: target.account_status === "active" ? "none" : "876000h" });
      return reply({ error: profileChange.message }, 400);
    }

    const { error: auditError } = await admin.from("audit_logs").insert({
      actor_id: caller.id, action: `staff_${action}`, entity_type: "profile", entity_id: targetId,
      details: { target_role: target.role, previous_status: target.account_status, next_status: nextStatus },
    });
    if (auditError) {
      await admin.from("profiles").update({ account_status: target.account_status, updated_at: new Date().toISOString() }).eq("id", targetId);
      await admin.auth.admin.updateUserById(targetId, { ban_duration: target.account_status === "active" ? "none" : "876000h" });
      return reply({ error: "Account status change was rolled back because audit logging failed", details: auditError.message }, 500);
    }

    return reply({ ok: true, message: action === "disable" ? "Account disabled and blocked from authentication." : "Account enabled." });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : "Unexpected server error" }, 500);
  }
});
