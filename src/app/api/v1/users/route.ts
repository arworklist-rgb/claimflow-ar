import { z } from "zod";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { ApiError, handleApiError, ok, parseJsonBody } from "@/server/api/response";
import { requireAuth, requirePermission, writeAuditLog } from "@/server/auth/rbac";

const createUserSchema = z.object({
  first_name: z.string().min(1).max(80),
  last_name: z.string().min(1).max(80),
  email: z.string().email(),
  password: z
    .string()
    .min(8)
    .max(10)
    .regex(/[A-Z]/, "Must include at least 1 uppercase letter")
    .regex(/[0-9]/, "Must include at least 1 number")
    .regex(/[^A-Za-z0-9]/, "Must include at least 1 special character"),
  role_key: z.string().min(1),
  additional_roles: z.array(z.string()).optional().default([]),
  practice_ids: z.array(z.string().uuid()).optional().default([]),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    requirePermission(ctx, "users.manage");

    const supabase = await createSupabaseServerClient();
    const admin = createSupabaseAdminClient();
    const [usersRes, rolesRes] = await Promise.all([
      supabase
        .from("user_profiles")
        .select("id, full_name, email, status, color_index, last_login_at, role_id, roles(key, name), user_practices(practice_id)")
        .eq("organization_id", ctx.organizationId)
        .is("deleted_at", null)
        .order("full_name"),
      supabase.from("roles").select("id, key, name, description").order("name"),
    ]);

    if (usersRes.error) throw usersRes.error;
    if (rolesRes.error) throw rolesRes.error;

    const authList = await admin.auth.admin.listUsers({ perPage: 200 }).catch(() => null);
    const metaById = new Map<string, Record<string, unknown>>(
      (authList?.data?.users ?? []).map((au) => [au.id, (au.user_metadata as Record<string, unknown>) ?? {}]),
    );

    const enriched = (usersRes.data ?? []).map((u) => {
      const roleObj = u.roles as unknown as { key?: string; name?: string } | null;
      const meta = metaById.get(u.id);
      const additionalRoles = Array.isArray(meta?.additional_roles)
        ? (meta.additional_roles as string[])
        : [];
      return {
        ...u,
        additional_roles: additionalRoles,
        is_owner: roleObj?.key === "super_admin",
      };
    });

    return ok({ users: enriched, roles: rolesRes.data ?? [] });
  } catch (err) {
    return handleApiError(err, { route: "GET /api/v1/users" });
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth();
    requirePermission(ctx, "users.manage");

    const body = await parseJsonBody(req, createUserSchema);
    const admin = createSupabaseAdminClient();
    const fullName = `${body.first_name.trim()} ${body.last_name.trim()}`;
    const email = body.email.trim().toLowerCase();

    const { data: roleRow, error: roleErr } = await admin
      .from("roles")
      .select("id, key, name")
      .eq("key", body.role_key)
      .single();
    if (roleErr || !roleRow) {
      throw new ApiError(400, "INVALID_ROLE", `Unknown role: ${body.role_key}`);
    }

    const { data: authData, error: authErr } = await admin.auth.admin.createUser({
      email,
      password: body.password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        first_name: body.first_name.trim(),
        last_name: body.last_name.trim(),
        additional_roles: body.additional_roles,
      },
    });
    if (authErr || !authData.user) {
      throw new ApiError(400, "AUTH_CREATE_FAILED", authErr?.message ?? "Could not create user login.");
    }

    const userId = authData.user.id;
    const { data: profile, error: profErr } = await admin
      .from("user_profiles")
      .upsert({
        id: userId,
        organization_id: ctx.organizationId,
        email,
        full_name: fullName,
        role_id: roleRow.id,
        status: "Active",
        color_index: Math.floor(Math.random() * 6),
      })
      .select("id, full_name, email, status, color_index, role_id, roles(key, name)")
      .single();

    if (profErr) {
      await admin.auth.admin.deleteUser(userId).catch(() => {});
      throw profErr;
    }

    if (body.practice_ids.length > 0) {
      await admin.from("user_practices").insert(
        body.practice_ids.map((practiceId) => ({ user_id: userId, practice_id: practiceId })),
      );
    }

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "user.create",
      resourceType: "user_profile",
      resourceId: userId,
      metadata: { email, role_key: body.role_key, additional_roles: body.additional_roles },
    });

    return ok(
      {
        ...profile,
        additional_roles: body.additional_roles,
        is_owner: body.role_key === "super_admin",
      },
      201,
    );
  } catch (err) {
    return handleApiError(err, { route: "POST /api/v1/users" });
  }
}
