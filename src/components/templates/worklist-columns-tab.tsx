"use client";

import { useMemo, useState } from "react";
import { Lock, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDemoStore } from "@/lib/store/demo-store";
import { allFields, DEFAULT_WORKLIST_COLUMNS, isManualMapping, uidShort } from "@/lib/templates";
import type { WorklistColumn } from "@/lib/types";

const MAX_COLUMNS = 50;

const FIXED_COLUMNS = [
  { name: "Date of Service", note: "used for Aging calculation" },
  { name: "Denial Code", note: "picked inside the app" },
  { name: "Comment", note: "latest note on the claim" },
  { name: "Claim Status", note: "edited in the table" },
  { name: "Submission Status", note: "First / Second / Third" },
  { name: "Date", note: "last time the team worked it" },
  { name: "AR Level 1 & AR Level 2", note: "who uploaded / worked the claim" },
  { name: "Transaction By", note: "from the paid file" },
  { name: "Date/Time Stamp", note: "record created timestamp" },
  { name: "Aging", note: "calculated from Date of Service" },
  { name: "Actions", note: "edit icon, pinned right" },
];

const isLockedDateOfService = (c: Pick<WorklistColumn, "field" | "label">) =>
  c.field === "dos" || /^(date\s*of\s*service|service\s*date)$/i.test(c.label.trim());

interface WorklistColumnsTabProps {
  columns: WorklistColumn[];
  mappedColumns?: { field: string; header: string }[];
  softwareName?: string;
  onChangeColumns: (cols: WorklistColumn[]) => void;
  isAdmin: boolean;
}

export function WorklistColumnsTab({
  columns,
  mappedColumns = [],
  softwareName,
  onChangeColumns,
  isAdmin,
}: WorklistColumnsTabProps) {
  const customFields = useDemoStore((s) => s.customFields);

  const [newLabel, setNewLabel] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const readOnly = !isAdmin;

  // Fields actively mapped to a template field (not "Manual data input") in this software cannot be deleted.
  const mappedFieldSet = useMemo(() => {
    const set = new Set<string>();
    for (const col of mappedColumns) {
      if (!col.field || isManualMapping(col)) continue;
      set.add(col.field);
    }
    return set;
  }, [mappedColumns]);

  const patch = (id: string, p: Partial<WorklistColumn>) => {
    onChangeColumns(columns.map((c) => (c.id === id ? { ...c, ...p } : c)));
  };

  function handleAddColumn(e: React.FormEvent) {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) return setAddError("Enter a column name.");
    if (columns.some((c) => c.label.trim().toLowerCase() === label.toLowerCase())) {
      return setAddError(`"${label}" already exists.`);
    }
    if (columns.length >= MAX_COLUMNS) return setAddError(`Maximum ${MAX_COLUMNS} columns allowed.`);

    const matchedField = allFields(customFields).find((f) => f.label.toLowerCase() === label.toLowerCase());
    const fieldKey =
      matchedField && !columns.some((c) => c.field === matchedField.key)
        ? matchedField.key
        : uidShort("wf");
    onChangeColumns([...columns, { id: uidShort("wc"), label, field: fieldKey, visible: true }]);
    setNewLabel("");
    setAddError(null);
    toast.success(`Added "${label}" column — click Save to apply`);
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b p-5">
          <div className="space-y-1">
            <h2 className="text-sm font-bold">Worklist columns</h2>
            <p className="text-[13px] text-muted-foreground">
              Name each column shown on the Worklist before Denial Code. Every column here is automatically available in Field Mapping.
            </p>
          </div>
          {softwareName && (
            <Badge className="shrink-0 rounded-full border-transparent bg-neutral-950 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-neutral-950">
              {softwareName} · {columns.length} {columns.length === 1 ? "column" : "columns"}
            </Badge>
          )}
        </div>

        {!readOnly && (
          <form onSubmit={handleAddColumn} noValidate className="flex flex-wrap items-end gap-3 border-b bg-muted/30 p-5">
            <div className="min-w-48 flex-1 space-y-1.5">
              <Label htmlFor="wc-new-label">Column name</Label>
              <Input
                id="wc-new-label"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Facility"
                aria-invalid={!!addError}
                className="bg-card"
              />
            </div>
            <Button type="submit" disabled={columns.length >= MAX_COLUMNS}>
              <Plus aria-hidden /> Add worklist column
            </Button>
            {addError && (
              <p role="alert" className="w-full text-sm text-destructive">
                {addError}
              </p>
            )}
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <thead className="bg-muted/50 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="w-10 px-4 py-2 text-left font-semibold">#</th>
                <th className="px-2 py-2 text-left font-semibold">Column name</th>
                {!readOnly && <th className="w-16 px-3 py-2 text-right font-semibold">Delete</th>}
              </tr>
            </thead>
            <tbody>
              {columns.map((c, i) => {
                const inUse = mappedFieldSet.has(c.field);
                const locked = isLockedDateOfService(c);
                return (
                  <tr key={c.id} className="border-t align-middle">
                    <td className="px-4 py-2 text-muted-foreground tabular-nums">{i + 1}</td>
                    <td className="px-2 py-2">
                      <Input
                        aria-label={`Worklist column ${i + 1} name`}
                        value={c.label}
                        onChange={(e) => {
                          if (!locked) patch(c.id, { label: e.target.value });
                        }}
                        disabled={readOnly || locked}
                        className={locked ? "h-9 bg-muted text-muted-foreground" : "h-9 bg-card"}
                      />
                    </td>
                    {!readOnly && (
                      <td className="px-3 py-2 text-right">
                        {!locked && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="inline-flex">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Remove worklist column ${i + 1}`}
                                  disabled={inUse}
                                  className={inUse ? "opacity-40" : "hover:text-destructive"}
                                  onClick={() => onChangeColumns(columns.filter((x) => x.id !== c.id))}
                                >
                                  <Trash2 />
                                </Button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>
                              {inUse
                                ? `Used in Field Mapping (${softwareName ?? "this software"}) — cannot delete`
                                : "Delete unused column"}
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {columns.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                    No data columns. Add one above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onChangeColumns(DEFAULT_WORKLIST_COLUMNS);
                toast.info("Reset to default columns — click Save to apply");
              }}
            >
              <RotateCcw aria-hidden /> Reset to defaults
            </Button>
          </div>
        )}
      </Card>

      <Card className="gap-3 p-5">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Lock className="size-4 text-muted-foreground" aria-hidden /> Always on the worklist
        </div>
        <p className="text-[13px] text-muted-foreground">
          These workflow columns are built in and stay pinned around your data columns.
        </p>
        <ul className="space-y-1.5 text-sm">
          {FIXED_COLUMNS.map((c) => (
            <li key={c.name} className="flex items-baseline justify-between gap-2 border-t pt-1.5 first:border-t-0 first:pt-0">
              <span className="font-medium">{c.name}</span>
              <span className="text-xs text-muted-foreground">{c.note}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
