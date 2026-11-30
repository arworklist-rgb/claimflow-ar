import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { ApiError, handleApiError, ok, parseJsonBody } from "@/server/api/response";
import { requireAuth, requirePermission, writeAuditLog } from "@/server/auth/rbac";

const pgUuid = () => z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID");

const updatePracticeSchema = z.object({
  code: z.string().min(1).max(32).optional(),
  name: z.string().min(1).max(160).optional(),
  npi: z.string().max(20).nullable().optional(),
  software_template_id: pgUuid().nullable().optional(),
  status: z.enum(["Active", "Inactive"]).optional(),
  user_ids: z.array(pgUuid()).optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth();
    requirePermission(ctx, "practices.manage");

    const { id } = await context.params;
    const body = await parseJsonBody(req, updatePracticeSchema);
    const { user_ids, ...practiceFields } = body;
    const supabase = createSupabaseAdminClient();

    const { data, error } = await supabase
      .from("practices")
      .update(practiceFields)
      .eq("id", id)
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null)
      .select()
      .single();

    if (error || !data) throw new ApiError(404, "NOT_FOUND", "Practice not found.");

    if (user_ids !== undefined) {
      const { error: delErr } = await supabase.from("user_practices").delete().eq("practice_id", id);
      if (delErr) throw delErr;
      if (user_ids.length > 0) {
        const { error: insErr } = await supabase
          .from("user_practices")
          .insert(user_ids.map((user_id) => ({ user_id, practice_id: id })));
        if (insErr) throw insErr;
      }
    }

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "practice.update",
      resourceType: "practice",
      resourceId: id,
    });

    return ok(data);
  } catch (err) {
    return handleApiError(err, { route: "PATCH /api/v1/practices/[id]" });
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth();
    requirePermission(ctx, "practices.manage");

    const { id } = await context.params;
    const supabase = createSupabaseAdminClient();

    const { error } = await supabase
      .from("practices")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null);

    if (error) throw error;

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "practice.delete",
      resourceType: "practice",
      resourceId: id,
    });

    return ok({ deleted: true, id });
  } catch (err) {
    return handleApiError(err, { route: "DELETE /api/v1/practices/[id]" });
  }
}
