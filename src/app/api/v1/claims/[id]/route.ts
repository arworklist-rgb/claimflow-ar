import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { ApiError, handleApiError, ok, parseJsonBody } from "@/server/api/response";
import { requireAuth, requirePermission, requirePracticeAccess, writeAuditLog } from "@/server/auth/rbac";

const pgUuid = () => z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID");

const patchClaimSchema = z.object({
  action: z.string().min(1).optional(),
  submitted_status: z.enum(["First", "Second", "Third"]).nullable().optional(),
  denial_codes: z.array(z.string()).optional(),
  paid_amount: z.number().nonnegative().optional(),
  responsible: z.string().max(100).optional(),
  follow_up_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  escalated: z.boolean().optional(),
  archived: z.boolean().optional(),
  ar1_user_id: pgUuid().nullable().optional(),
  ar2_user_id: pgUuid().nullable().optional(),
  extra_fields: z.record(z.string(), z.unknown()).optional(),
  comment: z.string().max(2000).optional(),
  action_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAuth();
    requirePermission(ctx, "claims.write");

    const { id } = await context.params;
    const body = await parseJsonBody(req, patchClaimSchema);
    const supabase = createSupabaseAdminClient();

    const { data: existing, error: fetchError } = await supabase
      .from("claims")
      .select("id, practice_id, billed_amount, paid_amount, action, extra_fields")
      .eq("id", id)
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null)
      .single();

    if (fetchError || !existing) {
      throw new ApiError(404, "NOT_FOUND", "Claim not found.");
    }
    requirePracticeAccess(ctx, existing.practice_id);

    const { comment, action_date, archived, extra_fields, ...updates } = body;
    const nextPaid = updates.paid_amount ?? Number(existing.paid_amount);
    const isSettled = nextPaid >= Number(existing.billed_amount) && Number(existing.billed_amount) > 0;
    const hasExtraChanges = archived !== undefined || extra_fields !== undefined;
    const extraUpdate = hasExtraChanges
      ? {
          extra_fields: {
            ...((existing.extra_fields as Record<string, unknown>) ?? {}),
            ...(extra_fields ?? {}),
            ...(archived !== undefined
              ? { __archived: archived, __archivedAt: archived ? new Date().toISOString() : null }
              : {}),
          },
        }
      : {};

    const { data: updated, error: updateError } = await supabase
      .from("claims")
      .update({
        ...updates,
        ...extraUpdate,
        ...(isSettled && !updates.action ? { action: "Paid and closed", closed_at: new Date().toISOString() } : {}),
      })
      .eq("id", id)
      .eq("organization_id", ctx.organizationId)
      .select()
      .single();

    if (updateError) throw updateError;

    if (updates.action || comment) {
      await supabase.from("claim_events").insert({
        organization_id: ctx.organizationId,
        claim_id: id,
        actor_user_id: ctx.userId,
        action: updates.action ?? existing.action,
        action_date: action_date ?? new Date().toISOString().slice(0, 10),
        comment: comment ?? null,
      });
    }

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "claim.update",
      resourceType: "claim",
      resourceId: id,
      metadata: { fields: Object.keys(updates) },
    });

    return ok(updated);
  } catch (err) {
    return handleApiError(err, { route: "PATCH /api/v1/claims/[id]" });
  }
}
