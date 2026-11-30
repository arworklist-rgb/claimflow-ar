import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { handleApiError, ok, parseJsonBody } from "@/server/api/response";
import { requireAuth, requirePermission, writeAuditLog } from "@/server/auth/rbac";

const pgUuid = () => z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID");

const createPracticeSchema = z.object({
  code: z.string().min(1).max(32),
  name: z.string().min(1).max(160),
  npi: z.string().max(20).optional(),
  software_template_id: pgUuid().nullable().optional(),
  status: z.enum(["Active", "Inactive"]).optional().default("Active"),
  user_ids: z.array(pgUuid()).optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth();
    const supabase = createSupabaseAdminClient();

    const { data, error } = await supabase
      .from("practices")
      .select("*, user_practices ( user_id )")
      .eq("organization_id", ctx.organizationId)
      .is("deleted_at", null)
      .order("name", { ascending: true });

    if (error) throw error;
    return ok(data ?? []);
  } catch (err) {
    return handleApiError(err, { route: "GET /api/v1/practices" });
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth();
    requirePermission(ctx, "practices.manage");

    const body = await parseJsonBody(req, createPracticeSchema);
    const { user_ids, ...practiceFields } = body;
    const supabase = createSupabaseAdminClient();

    const { data, error } = await supabase
      .from("practices")
      .insert({ ...practiceFields, organization_id: ctx.organizationId })
      .select()
      .single();

    if (error) throw error;

    if (user_ids && user_ids.length > 0) {
      const { error: upErr } = await supabase
        .from("user_practices")
        .insert(user_ids.map((user_id) => ({ user_id, practice_id: data.id })));
      if (upErr) throw upErr;
    }

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "practice.create",
      resourceType: "practice",
      resourceId: data.id,
    });

    return ok(data, 201);
  } catch (err) {
    return handleApiError(err, { route: "POST /api/v1/practices" });
  }
}
