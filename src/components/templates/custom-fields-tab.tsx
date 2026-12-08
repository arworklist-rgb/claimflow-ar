"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pluralize } from "@/lib/format";
import { useDemoStore } from "@/lib/store/demo-store";
import { FIELD_TYPE_LABELS, uidShort } from "@/lib/templates";
import { CLAIM_ACTIONS, PAID_ACTION, type CustomField, type FieldType, type SoftwareColumn, type WorklistColumn } from "@/lib/types";

const TYPES = Object.keys(FIELD_TYPE_LABELS) as FieldType[];

interface CustomFieldsTabProps {
  customFields: CustomField[];
  softwareName?: string;
  mappedColumns: SoftwareColumn[];
  worklistColumns: WorklistColumn[];
  onChangeCustomFields: (fields: CustomField[]) => void;
  isAdmin: boolean;
  title?: string;
  description?: string;
  placeholder?: string;
  emptyMessage?: string;
  usageMode?: "claim" | "payment";
  defaultStatus?: string;
  onChangeDefaultStatus?: (status: string) => void;
}

export function CustomFieldsTab({
  customFields,
  softwareName,
  mappedColumns,
  worklistColumns,
  onChangeCustomFields,
  isAdmin,
  title = "Claim template fields",
  description = "Define claim template fields here. Once added, a field can be mapped from any software's template column and shown in a worklist column.",
  placeholder = "e.g. Facility",
  emptyMessage = "No custom fields yet.",
  usageMode = "claim",
  defaultStatus,
  onChangeDefaultStatus,
}: CustomFieldsTabProps) {
  const claims = useDemoStore((s) => s.claims);
  const claimStatuses = useDemoStore((s) => s.claimStatuses);
  const statusOptions = claimStatuses.length > 0 ? claimStatuses : [...CLAIM_ACTIONS];

  const [label, setLabel] = useState("");
  const [type, setType] = useState<FieldType>("text");
  const [error, setError] = useState<string | null>(null);

  const usage = (f: CustomField) => ({
    templates: mappedColumns.filter((c) =>
      usageMode === "payment"
        ? (c.paymentHeader ?? "").trim().toLowerCase() === f.label.trim().toLowerCase()
        : c.field === f.key || c.header.trim().toLowerCase() === f.label.trim().toLowerCase(),
    ).length,
    columns: worklistColumns.filter((c) => c.field === f.key).length,
    claims: claims.filter((c) => c.extra && f.key in c.extra).length,
  });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const name = label.trim();
    if (!name) return setError("Enter a field name.");
    if (customFields.some((f) => f.label.trim().toLowerCase() === name.toLowerCase())) {
      return setError(`“${name}” is already a field.`);
    }
    const id = uidShort("cf");
    const created: CustomField = { id, key: `x_${id.slice(3)}`, label: name, type };
    onChangeCustomFields([...customFields, created]);
    setLabel("");
    setError(null);
    toast.success(`${name} added — click Save to apply`);
  };

  return (
    <div>
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
          <div className="space-y-1">
            <h2 className="text-sm font-bold">{title}</h2>
            <p className="text-[13px] text-muted-foreground">{description}</p>
          </div>
          {softwareName && (
            <Badge className="shrink-0 rounded-full border-transparent bg-neutral-950 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-neutral-950">
              {softwareName} · {customFields.length} {pluralize(customFields.length, "field")}
            </Badge>
          )}
        </div>

        {onChangeDefaultStatus && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-b bg-muted/20 p-5">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">Claim Status update</p>
              <p className="text-[13px] text-muted-foreground">
                Select Claim status to default when Payment File is uploaded
              </p>
            </div>
            <div className="w-64">
              <Select
                value={defaultStatus || PAID_ACTION}
                onValueChange={onChangeDefaultStatus}
                disabled={!isAdmin}
              >
                <SelectTrigger aria-label="Default claim status for payment upload" className="w-full bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusOptions.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        {isAdmin && (
          <form onSubmit={add} noValidate className="flex flex-wrap items-end gap-3 border-b bg-muted/30 p-5">
            <div className="min-w-48 flex-1 space-y-1.5">
              <Label htmlFor="cf-label">Field name</Label>
              <Input
                id="cf-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={placeholder}
                aria-invalid={!!error}
                className="bg-card"
              />
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <div className="w-56 space-y-1.5">
              <Label htmlFor="cf-type">Type</Label>
              <Select value={type} onValueChange={(v) => setType(v as FieldType)}>
                <SelectTrigger id="cf-type" className="w-full bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {FIELD_TYPE_LABELS[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit">
              <Plus aria-hidden /> Add field
            </Button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-muted/50 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="w-10 px-4 py-2 text-left font-semibold">#</th>
                <th className="px-2 py-2 text-left font-semibold">Field name</th>
                <th className="w-56 px-2 py-2 text-left font-semibold">Type</th>
                <th className="px-3 py-2 text-left font-semibold">Usage</th>
              </tr>
            </thead>
            <tbody>
              {customFields.map((f, i) => {
                const u = usage(f);
                return (
                  <tr key={f.id} className="border-t align-middle">
                    <td className="px-4 py-2 text-muted-foreground tabular-nums">{i + 1}</td>
                    <td className="px-2 py-2">
                      <Input
                        aria-label={`Name of ${f.label}`}
                        defaultValue={f.label}
                        disabled={!isAdmin}
                        onBlur={(e) => {
                          const next = e.target.value.trim();
                          if (next && next !== f.label) {
                            onChangeCustomFields(customFields.map((x) => (x.id === f.id ? { ...x, label: next } : x)));
                          } else {
                            e.target.value = f.label;
                          }
                        }}
                        className="h-9 bg-card"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <Select
                        value={f.type}
                        onValueChange={(v) =>
                          onChangeCustomFields(customFields.map((x) => (x.id === f.id ? { ...x, type: v as FieldType } : x)))
                        }
                        disabled={!isAdmin}
                      >
                        <SelectTrigger aria-label={`Type of ${f.label}`} className="h-9 w-full bg-card">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {TYPES.map((t) => (
                            <SelectItem key={t} value={t}>
                              {FIELD_TYPE_LABELS[t]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {u.templates} template {pluralize(u.templates, "column")} · {u.columns} worklist {pluralize(u.columns, "column")} · {u.claims} {pluralize(u.claims, "claim")}
                    </td>
                  </tr>
                );
              })}
              {customFields.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {emptyMessage}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
