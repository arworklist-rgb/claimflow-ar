import { useDemoStore } from "@/lib/store/demo-store";
import type { CustomField, FieldType, Software, SoftwareColumn, WorklistColumn } from "@/lib/types";

interface WorklistMetaEntry {
  __meta: "worklistColumns";
  items: WorklistColumn[];
}

interface CustomFieldsMetaEntry {
  __meta: "customFields";
  items: CustomField[];
}

type SoftwareMetaEntry = WorklistMetaEntry | CustomFieldsMetaEntry;

interface TemplatesApiResponse {
  softwares: Array<{
    id: string;
    name: string;
    status: "Active" | "Inactive";
    columns_json: Array<SoftwareColumn | SoftwareMetaEntry>;
  }>;
  customFields: Array<{
    id: string;
    field_key: string;
    label: string;
    field_type: string;
    options?: { appType?: FieldType } | null;
  }>;
  worklistColumns: Array<{
    id: string;
    field_key: string;
    label: string;
    visible: boolean;
    sort_order: number;
  }>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapSqlTypeToApp(row: TemplatesApiResponse["customFields"][number]): FieldType {
  if (row.options?.appType) return row.options.appType;
  if (row.field_type === "date") return "date";
  if (row.field_type === "number") return "days";
  return "text";
}

export async function hydrateTemplatesFromSupabase(): Promise<void> {
  try {
    const res = await fetch("/api/v1/templates", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as { data?: TemplatesApiResponse };
    const payload = json.data;
    if (!payload) return;

    const patch: Partial<{ softwares: Software[]; customFields: CustomField[]; worklistColumns: WorklistColumn[] }> = {};

    if (payload.softwares.length > 0) {
      patch.softwares = payload.softwares.map((s) => {
        const raw = Array.isArray(s.columns_json) ? s.columns_json : [];
        const meta = raw.find(
          (item): item is WorklistMetaEntry =>
            typeof item === "object" && item !== null && "__meta" in item && item.__meta === "worklistColumns",
        );
        const cfMeta = raw.find(
          (item): item is CustomFieldsMetaEntry =>
            typeof item === "object" && item !== null && "__meta" in item && item.__meta === "customFields",
        );
        const cols = raw.filter(
          (item): item is SoftwareColumn =>
            typeof item === "object" && item !== null && !("__meta" in item),
        );
        return {
          id: s.id,
          name: s.name,
          status: s.status,
          columns: cols,
          ...(meta && Array.isArray(meta.items) ? { worklistColumns: meta.items } : {}),
          ...(cfMeta && Array.isArray(cfMeta.items) ? { customFields: cfMeta.items } : {}),
        };
      });
    }

    if (payload.customFields.length > 0) {
      patch.customFields = payload.customFields.map((f) => ({
        id: f.id,
        key: f.field_key,
        label: f.label,
        type: mapSqlTypeToApp(f),
      }));
    }

    if (payload.worklistColumns.length > 0) {
      patch.worklistColumns = payload.worklistColumns.map((w) => ({
        id: w.id,
        field: w.field_key,
        label: w.label,
        visible: w.visible,
      }));
    }

    if (Object.keys(patch).length > 0) {
      useDemoStore.setState(patch);
    }
  } catch {
    // Keep current store state if offline / unauthenticated
  }
}

export async function saveSoftwareToSupabase(software: Software): Promise<void> {
  try {
    const columnsPayload: Array<SoftwareColumn | SoftwareMetaEntry> = [
      ...software.columns,
      ...(software.worklistColumns
        ? [{ __meta: "worklistColumns" as const, items: software.worklistColumns }]
        : []),
      ...(software.customFields
        ? [{ __meta: "customFields" as const, items: software.customFields }]
        : []),
    ];
    const res = await fetch("/api/v1/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "software",
        ...(UUID_RE.test(software.id) ? { id: software.id } : {}),
        name: software.name,
        status: software.status,
        columns_json: columnsPayload,
      }),
    });
    if (!res.ok) return;
    const json = (await res.json()) as { data?: { id?: string } };
    const savedId = json.data?.id;
    if (savedId && savedId !== software.id) {
      useDemoStore.setState((s) => ({
        softwares: s.softwares.map((sw) => (sw.id === software.id ? { ...sw, id: savedId } : sw)),
      }));
    }
  } catch {
    // Non-blocking fallback
  }
}

export async function saveWorklistColumnsToSupabase(columns: WorklistColumn[]): Promise<boolean> {
  try {
    const res = await fetch("/api/v1/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "worklist_columns",
        columns: columns.map((c, idx) => ({
          field_key: c.field,
          label: c.label,
          visible: c.visible,
          sort_order: idx,
        })),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function saveCustomFieldToSupabase(field: CustomField): Promise<void> {
  try {
    await fetch("/api/v1/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "custom_field",
        field_key: field.key,
        label: field.label,
        field_type: field.type,
      }),
    });
  } catch {
    // Non-blocking fallback
  }
}
