"use client";

import { ArrowDown, ArrowUp, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { NOT_MAPPED } from "@/lib/templates";
import type { CustomField, Software, SoftwareColumn, WorklistColumn } from "@/lib/types";
import { TemplateHeaderSelect } from "./template-header-select";

interface SoftwareTabProps {
  software: Software;
  columns: SoftwareColumn[];
  worklistColumns: WorklistColumn[];
  onChangeColumns: (cols: SoftwareColumn[]) => void;
  customFields: CustomField[];
  paymentCustomFields: CustomField[];
  errors: string[];
  isAdmin: boolean;
}

export function SoftwareTab({
  software,
  columns,
  worklistColumns,
  onChangeColumns,
  customFields,
  paymentCustomFields,
  errors,
  isAdmin,
}: SoftwareTabProps) {
  const readOnly = !isAdmin;

  const patch = (id: string, p: Partial<SoftwareColumn>) =>
    onChangeColumns(columns.map((c) => (c.id === id ? { ...c, ...p } : c)));

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= columns.length) return;
    const copy = [...columns];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChangeColumns(copy);
  };

  // Worklist field options come strictly from Worklist Columns (plus any already-mapped key).
  const worklistFieldOptions = (() => {
    const map = new Map<string, string>();
    for (const wc of worklistColumns) {
      if (wc.field && !map.has(wc.field)) map.set(wc.field, wc.label);
    }
    for (const col of columns) {
      if (col.field && !map.has(col.field)) {
        const custom = customFields.find((f) => f.key === col.field);
        map.set(col.field, custom?.label ?? col.field);
      }
    }
    return Array.from(map.entries()).map(([field, label]) => ({ field, label }));
  })();

  const usedHeaders = columns.map((col) => col.header);
  const usedPaymentHeaders = columns.map((col) => col.paymentHeader ?? "");

  return (
    <Card className="gap-0 py-0">
      <div className="space-y-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold">Template columns</h3>
            <p className="text-[13px] text-muted-foreground">
              Map each Worklist field to its Excel Template Field header and choose which columns are required.
            </p>
          </div>
          <Badge className="shrink-0 rounded-full border-transparent bg-neutral-950 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-neutral-950">
            {software.name} · {columns.length} {columns.length === 1 ? "column" : "columns"}
          </Badge>
        </div>

        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="bg-muted/50 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="w-10 px-3 py-2 text-left font-semibold">#</th>
                <th className="w-52 px-2 py-2 text-left font-semibold">Worklist fields</th>
                {!readOnly && <th className="w-28 px-2 py-2 text-left font-semibold">Order</th>}
                <th className="w-20 px-2 py-2 text-center font-semibold">Required</th>
                <th className="px-2 py-2 text-left font-semibold">Claim Template Fields</th>
                <th className="px-2 py-2 text-left font-semibold">Payment Template Fields</th>
                <th className="w-28 px-2 py-2 text-center font-semibold">Search Key Field</th>
              </tr>
            </thead>
            <tbody>
              {columns.map((c, i) => {
                return (
                  <tr key={c.id} className="border-t align-middle">
                    <td className="px-3 py-2 text-muted-foreground tabular-nums">{i + 1}</td>
                    <td className="px-2 py-2">
                      <Select
                        value={c.field}
                        onValueChange={(field) => patch(c.id, { field })}
                        disabled={readOnly}
                      >
                        <SelectTrigger aria-label={`Column ${i + 1} maps to`} className="h-9 w-full bg-card">
                          <SelectValue placeholder="Choose worklist column" />
                        </SelectTrigger>
                        <SelectContent className="max-h-72">
                          {worklistFieldOptions.map((opt) => (
                            <SelectItem key={opt.field} value={opt.field}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    {!readOnly && (
                      <td className="px-2 py-2">
                        <div className="flex justify-start gap-0.5">
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move column ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                            <ArrowUp />
                          </Button>
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move column ${i + 1} down`} disabled={i === columns.length - 1} onClick={() => move(i, 1)}>
                            <ArrowDown />
                          </Button>
                          <Switch
                            aria-label={`Column ${i + 1} ${c.hidden ? "hidden" : "shown"} in template`}
                            checked={!c.hidden}
                            disabled={readOnly}
                            onCheckedChange={(on) => patch(c.id, { hidden: !on })}
                            className="mx-1.5 self-center"
                          />
                        </div>
                      </td>
                    )}
                    <td className="px-2 py-2 text-center">
                      <Checkbox
                        aria-label={`Column ${i + 1} required`}
                        checked={c.required}
                        disabled={readOnly}
                        onCheckedChange={(v) => patch(c.id, { required: v === true })}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <TemplateHeaderSelect
                        aria-label={`Column ${i + 1} name`}
                        value={c.header}
                        onChange={(header) => patch(c.id, { header })}
                        customFields={customFields}
                        usedHeaders={usedHeaders}
                        disabled={readOnly}
                        className="h-9 w-full bg-card"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <TemplateHeaderSelect
                        aria-label={`Column ${i + 1} payment field`}
                        value={c.paymentHeader || NOT_MAPPED}
                        onChange={(paymentHeader) => patch(c.id, { paymentHeader })}
                        customFields={paymentCustomFields}
                        usedHeaders={usedPaymentHeaders}
                        defaultOption={NOT_MAPPED}
                        groupLabel="Payment Template Fields"
                        disabled={readOnly}
                        className="h-9 w-full bg-card"
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <Checkbox
                        aria-label={`Column ${i + 1} search key field`}
                        checked={Boolean(c.searchKey)}
                        disabled={readOnly}
                        onCheckedChange={(v) => patch(c.id, { searchKey: v === true })}
                      />
                    </td>
                  </tr>
                );
              })}
              {columns.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                    No columns yet. Add columns in the Worklist Columns tab.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {errors.length > 0 && (
          <ul role="alert" aria-label="Template problems" className="space-y-1 rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            {errors.map((e) => (
              <li key={e} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {e}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
