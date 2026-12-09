import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { ApiError, handleApiError, ok, parseJsonBody } from "@/server/api/response";
import { requireAuth, requirePermission, writeAuditLog } from "@/server/auth/rbac";

const updateUserSchema = z.object({
  full_name: z.string().min(1).max(160).optional(),
  email: z.string().email().optional(),
  status: z.enum(["Active", "Inactive"]).optional(),
  role_key: z.string().min(1).optional(),
  additional_roles: z.array(z.string()).optional(),
  password: z
    .string()
    .min(8)
    .max(10)
    .regex(/[A-Z]/, "Must include at least 1 uppercase letter")
    .regex(/[0-9]/, "Must include at least 1 number")
    .regex(/[^A-Za-z0-9]/, "Must include at least 1 special character")
    .optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth();
    requirePermission(ctx, "users.manage");
    const { id } = await context.params;
    const body = await parseJsonBody(req, updateUserSchema);
    const admin = createSupabaseAdminClient();

    const patch: Record<string, unknown> = {};
    if (body.full_name !== undefined) patch.full_name = body.full_name.trim();
    if (body.email !== undefined) patch.email = body.email.trim().toLowerCase();
    if (body.status !== undefined) patch.status = body.status;

    if (body.role_key) {
      const { data: roleRow, error: roleErr } = await admin
        .from("roles")
        .select("id")
        .eq("key", body.role_key)
        .single();
      if (roleErr || !roleRow) {
        throw new ApiError(400, "INVALID_ROLE", `Unknown role: ${body.role_key}`);
      }
      patch.role_id = roleRow.id;
    }

    if (Object.keys(patch).length > 0) {
      const { error } = await admin
        .from("user_profiles")
        .update(patch)
        .eq("id", id)
        .eq("organization_id", ctx.organizationId);
      if (error) throw error;
    }

    if (body.email !== undefined || body.password !== undefined || body.additional_roles !== undefined || body.full_name !== undefined) {
      await admin.auth.admin.updateUserById(id, {
        ...(body.email ? { email: body.email.trim().toLowerCase() } : {}),
        ...(body.password ? { password: body.password } : {}),
        user_metadata: {
          ...(body.full_name ? { full_name: body.full_name.trim() } : {}),
          ...(body.additional_roles ? { additional_roles: body.additional_roles } : {}),
        },
      });
    }

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "user.update",
      resourceType: "user_profile",
      resourceId: id,
    });

    return ok({ id });
  } catch (err) {
    return handleApiError(err, { route: "PATCH /api/v1/users/[id]" });
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth();
    requirePermission(ctx, "users.manage");
    const { id } = await context.params;
    const admin = createSupabaseAdminClient();

    const { data: target, error: findErr } = await admin
      .from("user_profiles")
      .select("id, roles(key)")
      .eq("id", id)
      .eq("organization_id", ctx.organizationId)
      .single();

    if (findErr || !target) {
      throw new ApiError(404, "NOT_FOUND", "User not found.");
    }

    const roleObj = target.roles as unknown as { key?: string } | null;
    if (roleObj?.key === "super_admin") {
      throw new ApiError(403, "OWNER_PROTECTED", "Admin owner user cannot be deleted.");
    }

    const { error } = await admin
      .from("user_profiles")
      .update({ deleted_at: new Date().toISOString(), status: "Inactive" })
      .eq("id", id)
      .eq("organization_id", ctx.organizationId);
    if (error) throw error;

    await admin.auth.admin.deleteUser(id).catch(() => {});

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "user.delete",
      resourceType: "user_profile",
      resourceId: id,
    });

    return ok({ id, deleted: true });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/v1/users/[id]" });
  }
}
