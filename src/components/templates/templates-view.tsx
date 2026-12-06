"use client";

import { useEffect, useMemo, useState } from "react";
import { Columns3, CreditCard, FileSpreadsheet, Lock, Plus, Save, Shapes } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/auth/use-auth";
import { useDemoStore } from "@/lib/store/demo-store";
import { hydrateTemplatesFromSupabase, saveSoftwareToSupabase } from "@/lib/supabase/templates-sync";
import { DEFAULT_WORKLIST_COLUMNS, ensureClaimNoField, MANUAL_DATA_INPUT, NOT_MAPPED, uidShort, validateSoftware } from "@/lib/templates";
import type { CustomField, SoftwareColumn, WorklistColumn } from "@/lib/types";
import { CustomFieldsTab } from "./custom-fields-tab";
import { SoftwareTab } from "./software-tab";
import { WorklistColumnsTab } from "./worklist-columns-tab";

function ensureUniqueWorklistFields(cols: WorklistColumn[]): WorklistColumn[] {
  const seen = new Set<string>();
  return cols.map((c, idx) => {
    const base = c.field || uidShort("wf");
    if (!seen.has(base)) {
      seen.add(base);
      return base === c.field ? c : { ...c, field: base };
    }
    let unique = `${base}_${idx + 1}`;
    while (seen.has(unique)) unique = `${unique}_x`;
    seen.add(unique);
    return { ...c, field: unique };
  });
}

function deriveWorklistColumns(
  savedCols: WorklistColumn[] | undefined,
  softwareCols: SoftwareColumn[],
  fallbackCols: WorklistColumn[],
): WorklistColumn[] {
  if (savedCols && savedCols.length > 0) return ensureUniqueWorklistFields(savedCols);
  if (fallbackCols.length > 0) return ensureUniqueWorklistFields(fallbackCols);
  if (softwareCols.length > 0) {
    return ensureUniqueWorklistFields(
      softwareCols
        .filter((c) => !c.hidden && c.field)
        .map((c) => ({
          id: uidShort("wc"),
          label: c.header || c.field,
          field: c.field,
          visible: true,
        })),
    );
  }
  return ensureUniqueWorklistFields(DEFAULT_WORKLIST_COLUMNS);
}

/** Settings > Worklist Settings. Super users (admins) edit it; everyone else can look. */
export function TemplatesView() {
  const { can, authenticated } = useAuth();
  const isAdmin = can("templates.manage");

  useEffect(() => {
    if (authenticated) {
      void hydrateTemplatesFromSupabase();
    }
  }, [authenticated]);

  const softwares = useDemoStore((s) => s.softwares);
  const globalCustomFields = useDemoStore((s) => s.customFields);
  const globalWorklistColumns = useDemoStore((s) => s.worklistColumns);
  const selectedId = useDemoStore((s) => s.selectedSoftwareId) ?? null;
  const setSelectedId = useDemoStore((s) => s.setSelectedSoftware);
  const addSoftware = useDemoStore((s) => s.addSoftware);
  const updateSoftware = useDemoStore((s) => s.updateSoftware);

  const activeSoftware = softwares.find((x) => x.id === selectedId) ?? softwares[0];

  const [draftColumns, setDraftColumns] = useState<SoftwareColumn[] | null>(null);
  const [draftWorklistCols, setDraftWorklistCols] = useState<WorklistColumn[] | null>(null);
  const [draftCustomFields, setDraftCustomFields] = useState<CustomField[] | null>(null);
  const [draftPaymentCustomFields, setDraftPaymentCustomFields] = useState<CustomField[] | null>(null);
  const [softwareSwitched, setSoftwareSwitched] = useState(false);

  const [adding, setAdding] = useState(false);
  const [newSwName, setNewSwName] = useState("");
  const [copyFrom, setCopyFrom] = useState("sw-standard");

  const currentWorklistCols = useMemo(
    () =>
      draftWorklistCols ??
      deriveWorklistColumns(activeSoftware?.worklistColumns, draftColumns ?? activeSoftware?.columns ?? [], globalWorklistColumns),
    [draftWorklistCols, activeSoftware, draftColumns, globalWorklistColumns],
  );

  const currentCustomFields = useMemo(
    () => ensureClaimNoField(draftCustomFields ?? activeSoftware?.customFields ?? globalCustomFields),
    [draftCustomFields, activeSoftware, globalCustomFields],
  );

  const currentPaymentCustomFields = useMemo(
    () => draftPaymentCustomFields ?? activeSoftware?.paymentCustomFields ?? [],
    [draftPaymentCustomFields, activeSoftware],
  );

  const currentColumns = useMemo(() => {
    const base = draftColumns ?? activeSoftware?.columns ?? [];
    const availableFields = currentCustomFields;
    const findMatchedLabel = (field: string, label?: string) => {
      if (label?.trim().toLowerCase() === MANUAL_DATA_INPUT.toLowerCase()) return undefined;
      return (
        (label ? availableFields.find((f) => f.label.trim().toLowerCase() === label.trim().toLowerCase()) : undefined) ??
        availableFields.find((f) => f.key === field)
      );
    };

    const usedBaseIds = new Set<string>();
    const matchedEntries = currentWorklistCols.map((wc) => {
      const existing =
        base.find((c) => !usedBaseIds.has(c.id) && c.id === `col-${wc.id}`) ??
        base.find((c) => !usedBaseIds.has(c.id) && c.field === wc.field);
      if (existing) usedBaseIds.add(existing.id);
      return { wc, existing };
    });

    const validTemplateLabelMap = new Map<string, string>();
    for (const f of availableFields) {
      const key = f.label.trim().toLowerCase();
      if (key && !validTemplateLabelMap.has(key)) validTemplateLabelMap.set(key, f.label);
    }

    const usedHeaders = new Set(
      matchedEntries
        .map((e) => e.existing?.header.trim().toLowerCase() ?? "")
        .filter((h) => h && h !== MANUAL_DATA_INPUT.toLowerCase() && validTemplateLabelMap.has(h)),
    );

    return matchedEntries.map(({ wc, existing }) => {
      if (existing) {
        const synced = draftColumns === null && existing.field !== wc.field ? { ...existing, field: wc.field } : existing;
        const headerKey = synced.header.trim().toLowerCase();
        const canonicalHeader = validTemplateLabelMap.get(headerKey);
        const isStaleHeader =
          draftColumns === null &&
          headerKey !== MANUAL_DATA_INPUT.toLowerCase() &&
          !canonicalHeader;
        if (draftColumns !== null || (headerKey !== MANUAL_DATA_INPUT.toLowerCase() && !isStaleHeader)) {
          if (draftColumns === null && canonicalHeader && synced.header !== canonicalHeader) {
            return { ...synced, header: canonicalHeader };
          }
          return synced;
        }
        const matched = findMatchedLabel(synced.field, wc.label);
        if (!matched) return isStaleHeader ? { ...synced, header: MANUAL_DATA_INPUT } : synced;
        const key = matched.label.trim().toLowerCase();
        if (usedHeaders.has(key)) return isStaleHeader ? { ...synced, header: MANUAL_DATA_INPUT } : synced;
        usedHeaders.add(key);
        return { ...synced, header: matched.label };
      }

      const matched = findMatchedLabel(wc.field, wc.label);
      const canUseMatched = matched && !usedHeaders.has(matched.label.trim().toLowerCase());
      const defaultHeader = canUseMatched ? matched.label : MANUAL_DATA_INPUT;
      if (canUseMatched) usedHeaders.add(matched.label.trim().toLowerCase());
      return {
        id: `col-${wc.id}`,
        field: wc.field,
        header: defaultHeader,
        aliases: [],
        required: false,
      };
    });
  }, [draftColumns, activeSoftware, currentWorklistCols, currentCustomFields]);

  const mappingErrors = useMemo(
    () =>
      activeSoftware
        ? validateSoftware({ name: activeSoftware.name, columns: currentColumns }, currentCustomFields)
        : [],
    [activeSoftware, currentColumns, currentCustomFields],
  );

  const worklistErrors = useMemo(
    () => (currentWorklistCols.some((c) => !c.label.trim()) ? ["Worklist columns: enter a name for every column."] : []),
    [currentWorklistCols],
  );

  const dirty =
    softwareSwitched ||
    draftColumns !== null ||
    draftWorklistCols !== null ||
    draftCustomFields !== null ||
    draftPaymentCustomFields !== null;

  const canSave = dirty && worklistErrors.length === 0 && (draftColumns === null || mappingErrors.length === 0);

  function handleSwitchSoftware(nextId: string) {
    if (nextId === activeSoftware?.id) return;
    setSelectedId(nextId);
    setDraftColumns(null);
    setDraftWorklistCols(null);
    setDraftCustomFields(null);
    setDraftPaymentCustomFields(null);
    setSoftwareSwitched(true);
  }

  function handleSaveAll() {
    if (!activeSoftware) return;
    if (worklistErrors.length > 0) {
      toast.error(worklistErrors[0]);
      return;
    }
    if (draftColumns !== null && mappingErrors.length > 0) {
      toast.error(mappingErrors[0]);
      return;
    }
    const cleanColumns = currentColumns.map((c) => ({
      ...c,
      header: c.header.trim(),
      paymentHeader: c.paymentHeader?.trim() || NOT_MAPPED,
      aliases: c.aliases.map((a) => a.trim()).filter(Boolean),
    }));
    updateSoftware(activeSoftware.id, {
      name: activeSoftware.name,
      status: activeSoftware.status,
      columns: cleanColumns,
      worklistColumns: currentWorklistCols,
      customFields: currentCustomFields,
      paymentCustomFields: currentPaymentCustomFields,
    });
    void saveSoftwareToSupabase({
      ...activeSoftware,
      columns: cleanColumns,
      worklistColumns: currentWorklistCols,
      customFields: currentCustomFields,
      paymentCustomFields: currentPaymentCustomFields,
    });
    setSelectedId(activeSoftware.id);
    setDraftColumns(null);
    setDraftWorklistCols(null);
    setDraftCustomFields(null);
    setDraftPaymentCustomFields(null);
    setSoftwareSwitched(false);
    toast.success(`Saved settings for ${activeSoftware.name}`);
  }

  const tab = "px-3 text-sm font-semibold sm:px-4 sm:text-[15px] data-active:text-primary h-full flex-none gap-2";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Worklist Settings"
        description="Each billing software exports its own Excel layout. Set up its columns and names here, choose what the worklist displays, and add fields of your own."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {activeSoftware && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground hidden text-xs font-semibold uppercase sm:inline">
                  Billing Software:
                </span>
                <Select value={activeSoftware.id} onValueChange={handleSwitchSoftware}>
                  <SelectTrigger aria-label="Billing software" className="w-52 bg-card">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {softwares.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {isAdmin && (
              <>
                <Button type="button" variant="outline" className="bg-card" onClick={() => setAdding(true)}>
                  <Plus className="size-4" aria-hidden /> Add
                </Button>
                <Button
                  type="button"
                  disabled={!canSave}
                  onClick={handleSaveAll}
                >
                  <Save className="size-4" aria-hidden /> Save
                </Button>
              </>
            )}
          </div>
        }
      />

      {!isAdmin && (
        <p role="note" className="flex items-center gap-2.5 rounded-lg border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
          <Lock className="size-4 shrink-0" aria-hidden />
          Only super users (admins) can change worklist settings, columns and custom fields.
        </p>
      )}

      <Tabs defaultValue="worklist" className="gap-4">
        <TabsList variant="line" className="h-11 w-full justify-start gap-0 overflow-x-auto border-b p-0 sm:gap-2">
          <TabsTrigger value="worklist" className={tab}>
            <Columns3 aria-hidden /> Worklist Columns
          </TabsTrigger>
          <TabsTrigger value="fields" className={tab}>
            <Shapes aria-hidden /> Claim Template Fields
          </TabsTrigger>
          <TabsTrigger value="payment-fields" className={tab}>
            <CreditCard aria-hidden /> Payment Template Fields
          </TabsTrigger>
          <TabsTrigger value="software" className={tab}>
            <FileSpreadsheet aria-hidden /> Field Mapping
          </TabsTrigger>
        </TabsList>
        <TabsContent value="worklist">
          <WorklistColumnsTab
            columns={currentWorklistCols}
            mappedColumns={currentColumns}
            softwareName={activeSoftware?.name}
            onChangeColumns={setDraftWorklistCols}
            isAdmin={isAdmin}
          />
        </TabsContent>
        <TabsContent value="fields">
          <CustomFieldsTab
            key={activeSoftware?.id}
            customFields={currentCustomFields}
            softwareName={activeSoftware?.name}
            mappedColumns={currentColumns}
            worklistColumns={currentWorklistCols}
            onChangeCustomFields={setDraftCustomFields}
            isAdmin={isAdmin}
          />
        </TabsContent>
        <TabsContent value="payment-fields">
          <CustomFieldsTab
            key={`payment-${activeSoftware?.id}`}
            customFields={currentPaymentCustomFields}
            softwareName={activeSoftware?.name}
            mappedColumns={currentColumns}
            worklistColumns={currentWorklistCols}
            onChangeCustomFields={setDraftPaymentCustomFields}
            isAdmin={isAdmin}
            title="Payment template fields"
            description="Define payment upload file fields here. Once added and saved, they appear in the Payment Template Fields dropdown in Field Mapping."
            placeholder="e.g. Paid Amount"
            emptyMessage="No payment template fields yet."
            usageMode="payment"
          />
        </TabsContent>
        <TabsContent value="software">
          {activeSoftware && (
            <SoftwareTab
              software={activeSoftware}
              columns={currentColumns}
              worklistColumns={currentWorklistCols}
              onChangeColumns={setDraftColumns}
              customFields={currentCustomFields}
              paymentCustomFields={currentPaymentCustomFields}
              errors={mappingErrors}
              isAdmin={isAdmin}
            />
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = newSwName.trim();
              if (!trimmed) return;
              const created = addSoftware(trimmed, copyFrom === "none" ? undefined : copyFrom);
              setSelectedId(created.id);
              void saveSoftwareToSupabase(created);
              setDraftColumns(null);
              setDraftWorklistCols(null);
              setSoftwareSwitched(true);
              setNewSwName("");
              setAdding(false);
              toast.success(`${created.name} added`);
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>Add billing software</DialogTitle>
              <DialogDescription>Start from an existing template and configure its columns.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="header-sw-name">Software name</Label>
              <Input id="header-sw-name" required autoFocus placeholder="e.g. NextGen" value={newSwName} onChange={(e) => setNewSwName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Start from</Label>
              <Select value={copyFrom} onValueChange={setCopyFrom}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Empty template</SelectItem>
                  {softwares.map((x) => (
                    <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
              <Button type="submit">Add software</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
