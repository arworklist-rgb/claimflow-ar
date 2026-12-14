"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Archive, ChevronDown, ClipboardList, Download, FileDown, Pencil, Plus, RefreshCw, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth/use-auth";
import { ActionPopupDialog } from "./action-popup-dialog";
import { AddClaimDialog } from "./add-claim-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { LabeledSelect } from "@/components/shared/labeled-select";
import { PageHeader } from "@/components/shared/page-header";
import { StaffChip } from "@/components/shared/staff-chip";
import { useDataTable, type Column } from "@/components/shared/use-data-table";
import {
  ageInDays,
  balanceOf,
  bucketOfAge,
  bucketShort,
  isClosed,
  lastWorkedAt,
  latestComment,
  type BucketId,
} from "@/lib/claims";
import { findStaff } from "@/lib/excel/assignment";
import { exportWorklist } from "@/lib/excel/claims-export";
import { downloadSoftwareTemplate } from "@/lib/excel/software-template";
import { parseAmount } from "@/lib/excel/parse";
import { formatCurrency, formatDate, formatDateNumeric, pluralize } from "@/lib/format";
import { codeSortKey } from "@/lib/denial-codes";
import { claimFieldText, fieldDef, inferBuiltInKey, isManualMapping, resolveColumnField } from "@/lib/templates";
import { ALL_PRACTICES, useDemoStore } from "@/lib/store/demo-store";
import { hydrateAllFromSupabase } from "@/lib/supabase/store-sync";
import { useCurrentUser } from "@/lib/store/selectors";
import { useStoreHydrated } from "@/lib/store/use-store-hydrated";
import { CLAIM_ACTIONS, SUBMITTED_STATUSES, type Claim, type ClaimAction, type WorklistColumn } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BucketTabs, type BucketFilter } from "./bucket-tabs";
import { ClaimEditDialog } from "./claim-edit-dialog";
import { DenialCodeFilter, DenialCodesCell } from "./denial-codes-field";
import { ActionSelect, InlineTextCell, SubmittedSelect } from "./inline-cells";
import { SummaryCards } from "./summary-cards";

const BUCKET_STYLES: Record<BucketId, string> = {
  "0-30": "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  "31-60": "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  "61-90": "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300",
  "91-120": "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
  "120+": "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
};

export function WorklistView() {
  const hydrated = useStoreHydrated();
  const claims = useDemoStore((s) => s.claims);
  const practices = useDemoStore((s) => s.practices);
  const denialCodes = useDemoStore((s) => s.denialCodes);
  const uploadLogs = useDemoStore((s) => s.uploadLogs);
  const selectedPracticeId = useDemoStore((s) => s.selectedPracticeId);
  const users = useDemoStore((s) => s.users);
  const updateClaim = useDemoStore((s) => s.updateClaim);
  const patchClaim = useDemoStore((s) => s.patchClaim);
  const setClaimExtraField = useDemoStore((s) => s.setClaimExtraField);
  const archiveClaims = useDemoStore((s) => s.archiveClaims);
  const setClaimDenialCodes = useDemoStore((s) => s.setClaimDenialCodes);
  const globalWorklistColumns = useDemoStore((s) => s.worklistColumns);
  const customFields = useDemoStore((s) => s.customFields);
  const softwares = useDemoStore((s) => s.softwares);
  const claimStatuses = useDemoStore((s) => s.claimStatuses);
  const currentUser = useCurrentUser().name;

  // Ages are computed against current time and refreshed whenever the Worklist is opened or focused.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const onFocus = () => setNow(Date.now());
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const [bucket, setBucket] = useState<BucketFilter>("all");
  const [responsible, setResponsible] = useState("all");
  const [actionFilter, setActionFilter] = useState("all");
  const [submitted, setSubmitted] = useState("all");
  const [assignee, setAssignee] = useState("all");
  const [hideClosed, setHideClosed] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [denialFilter, setDenialFilter] = useState<string[]>([]);
  // The claim open in the edit popup. Rows no longer open anything on click; only the edit icon does.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [actionPopup, setActionPopup] = useState<{ claim: Claim; action: ClaimAction } | null>(null);

  const { can, roleKey, practiceIds, userId } = useAuth();
  const canWrite = can("claims.write");
  const allowedPractices = useMemo(() => {
    if (roleKey !== "ar_1") return practices;
    return practices.filter((p) => practiceIds.includes(p.id) || p.userIds.includes(userId));
  }, [roleKey, practices, practiceIds, userId]);
  const hasNoPracticeAccess = roleKey === "ar_1" && allowedPractices.length === 0;

  // A persisted practice id can outlive its practice.
  const defaultPracticeId = allowedPractices.find((p) => p.status === "Active")?.id ?? allowedPractices[0]?.id ?? ALL_PRACTICES;
  const practiceFilter = allowedPractices.some((p) => p.id === selectedPracticeId) ? selectedPracticeId : defaultPracticeId;
  const selectedPractice = allowedPractices.find((p) => p.id === practiceFilter);
  const tiedSoftware = selectedPractice?.softwareId
    ? softwares.find((sw) => sw.id === selectedPractice.softwareId)
    : undefined;
  const activeSoftware =
    tiedSoftware ??
    softwares.find((sw) => sw.name.toLowerCase().includes("standard")) ??
    softwares[0];
  const effectiveCustomFields = activeSoftware?.customFields ?? customFields;
  const extraDosFor = (c: Claim) => {
    const dosCol = activeSoftware?.columns.find(
      (col) => inferBuiltInKey(col.header) === "dos" || col.field === "dos",
    );
    return (dosCol ? c.extra?.[dosCol.field] : undefined) ?? c.extra?.dos;
  };
  const worklistColumns = useMemo(() => {
    if (activeSoftware?.worklistColumns?.length) return activeSoftware.worklistColumns;
    if (activeSoftware?.columns?.length) {
      return activeSoftware.columns
        .filter((c) => !c.hidden && c.field)
        .map((c) => ({ id: c.id, label: c.header || c.field, field: c.field, visible: true }));
    }
    return globalWorklistColumns;
  }, [activeSoftware, globalWorklistColumns]);

  const scoped = useMemo(
    () =>
      hasNoPracticeAccess
        ? []
        : claims.filter((c) => {
            if (practiceFilter === ALL_PRACTICES) return true;
            if (c.practiceId !== practiceFilter) return false;
            if (activeSoftware && c.softwareId && c.softwareId !== activeSoftware.id) return false;
            return true;
          }),
    [claims, practiceFilter, activeSoftware, hasNoPracticeAccess],
  );
  const bucketScope = useMemo(
    () => scoped.filter((c) => !(hideClosed && isClosed(c)) && (showArchived || !c.archived)),
    [scoped, hideClosed, showArchived],
  );
  const responsibleParties = useMemo(() => [...new Set(scoped.map((c) => c.responsible).filter(Boolean))].sort(), [scoped]);
  const responsibleFilter = responsible === "all" || responsibleParties.includes(responsible) ? responsible : "all";

  // Active staff, plus anyone deactivated who is still assigned to a claim in view.
  const assigneeOptions = useMemo(() => {
    const assigned = new Set(scoped.flatMap((c) => [c.ar1UserId, c.ar2UserId]));
    return users
      .filter((u) => u.status === "Active" || assigned.has(u.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((u) => ({ value: u.id, label: u.status === "Active" ? u.name : `${u.name} (deactivated)` }));
  }, [users, scoped]);
  const assigneeFilter = ["all", "none"].includes(assignee) || assigneeOptions.some((o) => o.value === assignee) ? assignee : "all";
  const userName = (id?: string) => users.find((u) => u.id === id)?.name ?? "";

  // Denial code filter options: active codes, plus inactive ones still sitting on claims in view.
  const denialOptions = useMemo(() => {
    const inUse = new Set(scoped.flatMap((c) => c.denialCodes));
    return denialCodes.filter((c) => c.status === "Active" || inUse.has(c.code));
  }, [denialCodes, scoped]);
  const denialFilterLive = denialFilter.filter((code) => denialCodes.some((c) => c.code === code));

  const changeAction = (c: Claim, next: ClaimAction) => {
    setActionPopup({ claim: c, action: next });
  };

  // Dynamic data columns configured in Worklist Settings (each shows the field it is mapped to), then the fixed columns.
  const columns = useMemo<Column<Claim>[]>(() => {
    const mono = "font-mono text-[13px]";
    const nowrap = "whitespace-nowrap";
    const dash = <span className="text-muted-foreground">—</span>;
    const textCell = (value?: string) => (value ? value : dash);

    /** One configured worklist column: shows the template field it's mapped to, formatted for that field's type. */
    const dataColumn = (wc: WorklistColumn): Column<Claim> => {
      const mappedCol =
        activeSoftware?.columns.find((col) => col.id === `col-${wc.id}`) ??
        activeSoftware?.columns.find((col) => col.field === wc.field);
      const def = mappedCol ? resolveColumnField(mappedCol, effectiveCustomFields) : fieldDef(wc.field, effectiveCustomFields);
      const type = def?.type ?? "text";
      const fieldKey = def?.key ?? wc.field;
      const isManual = mappedCol ? isManualMapping(mappedCol) : !def;
      const fallbackBuiltInKey =
        inferBuiltInKey(def?.label ?? "") ??
        (mappedCol && !isManual ? inferBuiltInKey(mappedCol.header) : undefined) ??
        inferBuiltInKey(wc.label);
      const effectiveKey = def?.builtIn ? def.key : fallbackBuiltInKey ?? fieldKey;
      const base = { id: wc.id, header: wc.label || def?.label || "Column" };
      const readValue = (c: Claim) => {
        const direct = c.extra?.[wc.field] ?? (def ? c.extra?.[def.key] : undefined);
        if (direct !== undefined && direct !== "") return direct;
        const byField = claimFieldText(c, fieldKey);
        if (byField) return byField;
        return fallbackBuiltInKey ? claimFieldText(c, fallbackBuiltInKey) : "";
      };
      if (effectiveKey === "aging") {
        return {
          ...base,
          sortValue: (c) => ageInDays(c, now, extraDosFor(c)) ?? 0,
          cell: (c) => {
            const age = ageInDays(c, now, extraDosFor(c));
            const id = bucketOfAge(age);
            return (
              <span className={cn("inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums", BUCKET_STYLES[id])}>
                {bucketShort(id)}
                {age !== null && ` · ${age}d`}
              </span>
            );
          },
        };
      }
      if (isManual) {
        const isDateField = fallbackBuiltInKey === "claimDate" || fallbackBuiltInKey === "dos" || fallbackBuiltInKey === "billedDate";
        return {
          ...base,
          sortValue: readValue,
          className: cn(nowrap, isDateField && "tabular-nums"),
          cell: (c) => {
            const rawVal = readValue(c);
            return (
              <InlineTextCell
                label={wc.label || "Manual data input"}
                placeholder="Enter value"
                value={rawVal}
                display={rawVal ? (isDateField ? formatDateNumeric(rawVal) : rawVal) : dash}
                onCommit={(text) => setClaimExtraField(c.id, wc.field, text)}
              />
            );
          },
        };
      }
      switch (effectiveKey) {
        case "balance":
          return { ...base, headClassName: "text-right", className: "text-right font-bold tabular-nums", sortValue: balanceOf, cell: (c) => formatCurrency(balanceOf(c)) };
        case "paidAmount":
          return {
            ...base,
            headClassName: "text-right",
            className: "text-right",
            sortValue: (c) => c.paidAmount ?? -1,
            cell: (c) => (
              <InlineTextCell
                align="right"
                label="Paid Amount"
                inputMode="decimal"
                placeholder="0.00"
                value={c.paidAmount === undefined ? "" : String(c.paidAmount)}
                display={<span className="tabular-nums">{c.paidAmount === undefined ? dash : formatCurrency(c.paidAmount)}</span>}
                onCommit={(text) => patchClaim(c.id, { paidAmount: parseAmount(text) })}
              />
            ),
          };
        case "patientName":
          return { ...base, sortValue: readValue, className: nowrap, cell: (c) => <span className="font-medium">{textCell(readValue(c))}</span> };
        case "claimId":
        case "cpt":
        case "patientAcctNo":
        case "account":
          return { ...base, sortValue: readValue, className: cn(mono, nowrap), cell: (c) => textCell(readValue(c)) };
      }
      if (type === "date") {
        return { ...base, sortValue: readValue, className: cn(nowrap, "tabular-nums"), cell: (c) => (readValue(c) ? formatDateNumeric(readValue(c)) : dash) };
      }
      if (type === "currency") {
        const readNum = (c: Claim) => Number.parseFloat(readValue(c)) || 0;
        return {
          ...base,
          headClassName: "text-right",
          className: "text-right tabular-nums",
          sortValue: readNum,
          cell: (c) => (readValue(c) ? formatCurrency(readNum(c)) : dash),
        };
      }
      if (type === "days") {
        const readNum = (c: Claim) => Number.parseFloat(readValue(c)) || 0;
        return { ...base, sortValue: readNum, className: "tabular-nums", cell: (c) => (readValue(c) ? readValue(c) : dash) };
      }
      return { ...base, sortValue: readValue, className: nowrap, cell: (c) => textCell(readValue(c)) };
    };

    return [
      ...worklistColumns.filter((wc) => wc.visible).map(dataColumn),
      {
        id: "denial",
        header: "Denial Code",
        sortValue: (c) => (c.denialCodes[0] ? codeSortKey(c.denialCodes[0]) : "￿"),
        className: "min-w-44",
        cell: (c) => <DenialCodesCell value={c.denialCodes} codes={denialCodes} onChange={(next) => setClaimDenialCodes(c.id, next)} />,
      },
      {
        id: "action",
        header: "Claim Status",
        sortValue: (c) => claimStatuses.indexOf(c.action),
        cell: (c) => <ActionSelect value={c.action} onChange={(next) => changeAction(c, next)} />,
      },
      {
        id: "submitted",
        header: "Submission Status",
        sortValue: (c) => (c.submittedStatus ? SUBMITTED_STATUSES.indexOf(c.submittedStatus) + 1 : 0),
        cell: (c) => <SubmittedSelect value={c.submittedStatus} onChange={(next) => patchClaim(c.id, { submittedStatus: next })} />,
      },
      {
        id: "last",
        header: "Date",
        sortValue: (c) => lastWorkedAt(c) ?? "",
        className: cn(nowrap, "tabular-nums"),
        cell: (c) => {
          const at = lastWorkedAt(c);
          return at ? formatDateNumeric(at) : <span className="text-muted-foreground">Not yet</span>;
        },
      },
      {
        id: "ar",
        header: "AR Level 1 / Level 2",
        sortValue: (c) => userName(c.ar1UserId) || "￿",
        // Read-only: whoever uploads the claim is AR Level 1 (and AR Level 2 when a later upload updates it). Admins reassign in the popup.
        cell: (c) => {
          const ar1 = users.find((u) => u.id === c.ar1UserId);
          const ar2 = users.find((u) => u.id === c.ar2UserId);
          const ar1Label = c.ar1Name || ar1?.name;
          const ar2Label = c.ar2Name || ar2?.name;
          if (!ar1Label && !ar2Label) return <span className="text-muted-foreground">Unassigned</span>;
          return (
            <div className="space-y-1">
              {ar1Label && (
                ar1 ? (
                  <StaffChip user={{ ...ar1, name: ar1Label }} className="max-w-44" />
                ) : (
                  <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium">{ar1Label}</span>
                )
              )}
              {ar2Label && (
                ar2 ? (
                  <StaffChip user={{ ...ar2, name: ar2Label }} className="max-w-44 text-[13px] opacity-90" />
                ) : (
                  <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs opacity-90">{ar2Label}</span>
                )
              )}
            </div>
          );
        },
      },
      {
        id: "transactionBy",
        header: "Transaction By",
        sortValue: (c) => c.transactionBy ?? "",
        cell: (c) => {
          // Free text from the file; a user's name or email shows as that person.
          const user = c.transactionBy ? findStaff(c.transactionBy, users) : undefined;
          return (
            <InlineTextCell
              label="Transaction By"
              placeholder="Name or email"
              value={c.transactionBy ?? ""}
              display={user ? <StaffChip user={user} /> : <span className="whitespace-nowrap">{textCell(c.transactionBy)}</span>}
              onCommit={(text) => patchClaim(c.id, { transactionBy: text || undefined })}
            />
          );
        },
      },
      {
        id: "createdAt",
        header: "Date/Time Stamp",
        sortValue: (c) => c.createdAt ?? c.history?.at(-1)?.at ?? "",
        className: cn(nowrap, "tabular-nums text-xs text-muted-foreground"),
        cell: (c) => {
          const ts = c.createdAt ?? c.history?.at(-1)?.at;
          if (!ts) return dash;
          const d = new Date(ts);
          return Number.isNaN(d.getTime())
            ? ts
            : `${formatDateNumeric(ts)} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
        },
      },
      ...(!worklistColumns.some((wc) => wc.visible && (wc.field === "aging" || /^aging$/i.test(wc.label.trim())))
        ? [
            {
              id: "aging-fixed",
              header: "Aging",
              sortValue: (c: Claim) => ageInDays(c, now, extraDosFor(c)) ?? 0,
              cell: (c: Claim) => {
                const age = ageInDays(c, now, extraDosFor(c));
                const id = bucketOfAge(age);
                return (
                  <span className={cn("inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums", BUCKET_STYLES[id])}>
                    {bucketShort(id)}
                    {age !== null && ` · ${age}d`}
                  </span>
                );
              },
            },
          ]
        : []),
      {
        id: "edit",
        header: (
          <span className="inline-flex items-center gap-2">
            <Checkbox
              aria-label="Select all claims"
              checked={bucketScope.length > 0 && bucketScope.every((c) => selectedIds.has(c.id))}
              onCheckedChange={(v) => {
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (v === true) bucketScope.forEach((c) => next.add(c.id));
                  else bucketScope.forEach((c) => next.delete(c.id));
                  return next;
                });
              }}
            />
            <span>Actions</span>
          </span>
        ),
        stickyRight: true,
        headClassName: "text-center",
        className: "w-24 text-center",
        cell: (c) => (
          <div className="inline-flex items-center gap-1">
            <Checkbox
              aria-label={`Flag claim ${c.claimId} to archive`}
              checked={selectedIds.has(c.id)}
              onCheckedChange={(v) => {
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (v === true) next.add(c.id);
                  else next.delete(c.id);
                  return next;
                });
              }}
            />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Edit claim ${c.claimId}`} onClick={() => setEditingId(c.id)}>
                  <Pencil />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Edit claim</TooltipContent>
            </Tooltip>
          </div>
        ),
      },
    ];
  // eslint-disable-next-line react-hooks/exhaustive-deps -- userName and changeAction only read `users` / `currentUser`
  }, [denialCodes, now, users, patchClaim, setClaimExtraField, setClaimDenialCodes, updateClaim, currentUser, worklistColumns, activeSoftware, customFields, bucketScope, selectedIds]);

  const table = useDataTable({
    data: bucketScope,
    columns,
    searchText: (c) =>
      `${c.patientName} ${c.patientAcctNo ?? ""} ${c.account ?? ""} ${Object.values(c.extra ?? {}).join(" ")} ${latestComment(c)} ${c.claimId} ${c.responsible} ${c.provider} ${c.denialCodes.join(" ")} ${c.transactionBy ?? ""} ${userName(c.ar1UserId)} ${userName(c.ar2UserId)}`,
    filter: (c) =>
      (bucket === "all" || bucketOfAge(ageInDays(c, now, extraDosFor(c))) === bucket) &&
      (responsibleFilter === "all" || c.responsible === responsibleFilter) &&
      (actionFilter === "all" || c.action === actionFilter) &&
      (submitted === "all" || (submitted === "none" ? !c.submittedStatus : c.submittedStatus === submitted)) &&
      (assigneeFilter === "all" ||
        (assigneeFilter === "none"
          ? !c.ar1UserId && !c.ar2UserId
          : c.ar1UserId === assigneeFilter || c.ar2UserId === assigneeFilter)) &&
      (denialFilterLive.length === 0 || denialFilterLive.some((code) => c.denialCodes.includes(code))) &&
      (!dateFrom || (Boolean(c.dos) && c.dos.slice(0, 10) >= dateFrom)) &&
      (!dateTo || (Boolean(c.dos) && c.dos.slice(0, 10) <= dateTo)),
    filterKey: `${practiceFilter}|${bucket}|${responsibleFilter}|${actionFilter}|${submitted}|${assigneeFilter}|${denialFilterLive.join(",")}|${hideClosed}|${showArchived}|${dateFrom}|${dateTo}`,
    initialSort: { id: "patient", dir: "asc" },
    initialPageSize: 25,
  });

  const editingClaim = editingId ? (claims.find((c) => c.id === editingId) ?? null) : null;

  const lastBatch = uploadLogs.find((l) => l.type === "New");
  const description = !hydrated
    ? "Claims uploaded to your worklist."
    : claims.length === 0
      ? "Claims uploaded to your worklist."
      : `${lastBatch ? `Last batch: ${lastBatch.fileName} · uploaded ${formatDate(lastBatch.uploadedAt)} · ` : ""}${scoped.length.toLocaleString("en-US")} ${pluralize(scoped.length, "claim")}`;

  const [addingClaim, setAddingClaim] = useState(false);

  const uploadButton = (
    <Button asChild size="lg">
      <Link href="/upload-claims">
        <Upload aria-hidden /> Upload claims (.xlsx)
      </Link>
    </Button>
  );

  const actions = (
    <>
      <Button
        size="lg"
        variant="outline"
        className="bg-card"
        onClick={() => {
          setNow(Date.now());
          void hydrateAllFromSupabase(true);
          toast.success("Aging buckets refreshed");
        }}
      >
        <RefreshCw aria-hidden /> Refresh Aging
      </Button>
      {canWrite && (
        <Button size="lg" variant="outline" className="bg-card" onClick={() => setAddingClaim(true)}>
          <Plus aria-hidden /> Add claim
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="lg" className="bg-card">
            <Download aria-hidden /> Download template <ChevronDown className="opacity-60" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Template for which software?</DropdownMenuLabel>
          {softwares
            .filter((x) => x.status === "Active")
            .map((x) => (
              <DropdownMenuItem
                key={x.id}
                onSelect={async () => {
                  await downloadSoftwareTemplate(x, customFields);
                  toast.success(`${x.name} template downloaded`);
                }}
              >
                <Download /> {x.name}
              </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="outline"
        size="lg"
        className="bg-card"
        disabled={!hydrated || table.total === 0}
        onClick={async () => {
          await exportWorklist(table.filtered, denialCodes, users, customFields, worklistColumns);
          toast.success(`Exported ${table.total} ${pluralize(table.total, "claim")}`);
        }}
      >
        <FileDown aria-hidden /> Export worklist
      </Button>
      {uploadButton}
    </>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Worklist"
        badge={
          activeSoftware && (
            <Badge className="rounded-full border-transparent bg-neutral-950 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-neutral-950">
              {activeSoftware.name}
            </Badge>
          )
        }
        description={description}
        actions={actions}
        className="gap-4"
      />

      {!hydrated ? (
        <Card className="gap-3 p-5">
          <Skeleton className="h-10 w-full max-w-md" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </Card>
      ) : claims.length === 0 ? (
        <Card>
          <EmptyState
            icon={ClipboardList}
            title="Your worklist is empty"
            description="Upload an Excel file of claims and they'll show up here, ready to work. No file handy? Use “Try with a sample file” on the upload screen."
            action={uploadButton}
          />
        </Card>
      ) : (
        <>
          <SummaryCards claims={scoped} />

          <div className="min-w-0 space-y-4">
            <BucketTabs claims={bucketScope} value={bucket} onChange={setBucket} now={now} getDos={extraDosFor} />
          <DataTable
            key={`worklist-${practiceFilter}-${activeSoftware?.id ?? "default"}`}
            table={table}
            columns={columns}
            getRowId={(c) => c.id}
            noun="claims"
            stickyHeader
            searchPlaceholder="Patient, claim no, provider"
            emptyState={
              <EmptyState
                icon={ClipboardList}
                title="No claims match these filters"
                description="Try another bucket, responsible party, action or submitted status, or clear your search."
              />
            }
            filters={
              <>
                <LabeledSelect
                  label="Responsible:"
                  value={responsibleFilter}
                  onValueChange={setResponsible}
                  className="w-56"
                  options={[{ value: "all", label: "All" }, ...responsibleParties.map((p) => ({ value: p, label: p }))]}
                />
                <LabeledSelect
                  label="Claim Status:"
                  value={actionFilter}
                  onValueChange={setActionFilter}
                  className="w-64"
                  options={[
                    { value: "all", label: "All statuses" },
                    ...(claimStatuses.length > 0 ? claimStatuses : CLAIM_ACTIONS).map((a) => ({ value: a, label: a })),
                  ]}
                />
                <LabeledSelect
                  label="Submitted Status:"
                  value={submitted}
                  onValueChange={setSubmitted}
                  className="w-64"
                  options={[
                    { value: "all", label: "All" },
                    { value: "none", label: "Not submitted" },
                    ...SUBMITTED_STATUSES.map((v) => ({ value: v, label: v })),
                  ]}
                />
                <LabeledSelect
                  label="Assigned to:"
                  value={assigneeFilter}
                  onValueChange={setAssignee}
                  className="w-60"
                  options={[
                    { value: "all", label: "Anyone" },
                    { value: "none", label: "Unassigned" },
                    ...assigneeOptions,
                  ]}
                />
                <DenialCodeFilter value={denialFilterLive} onChange={setDenialFilter} options={denialOptions} />
                <div className="flex h-9 items-center gap-2 rounded-md border bg-card px-3">
                  <Checkbox id="hide-closed" checked={hideClosed} onCheckedChange={(v) => setHideClosed(v === true)} />
                  <Label htmlFor="hide-closed" className="cursor-pointer whitespace-nowrap">
                    Hide Paid and closed
                  </Label>
                </div>
                <div className="flex h-9 items-center gap-2 rounded-md border bg-card px-3">
                  <Checkbox id="show-archived" checked={showArchived} onCheckedChange={(v) => setShowArchived(v === true)} />
                  <Label htmlFor="show-archived" className="cursor-pointer whitespace-nowrap">
                    Show Archived
                  </Label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Date Range:</span>
                  <Label htmlFor="wl-date-from" className="text-xs text-muted-foreground">
                    From
                  </Label>
                  <Input
                    id="wl-date-from"
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="h-9 w-36 bg-card text-xs"
                  />
                  <Label htmlFor="wl-date-to" className="text-xs text-muted-foreground">
                    To
                  </Label>
                  <Input
                    id="wl-date-to"
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="h-9 w-36 bg-card text-xs"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ml-auto h-9 bg-card"
                  disabled={selectedIds.size === 0}
                  onClick={() => {
                    const ids = [...selectedIds];
                    const allArchived = ids.every((id) => claims.find((c) => c.id === id)?.archived);
                    const nextArchived = !allArchived;
                    archiveClaims(ids, nextArchived);
                    setSelectedIds(new Set());
                    toast.success(
                      nextArchived
                        ? `Archived ${ids.length} ${pluralize(ids.length, "claim")}`
                        : `Unarchived ${ids.length} ${pluralize(ids.length, "claim")}`,
                    );
                  }}
                >
                  <Archive className="size-4" aria-hidden />
                  {selectedIds.size > 0 && [...selectedIds].every((id) => claims.find((c) => c.id === id)?.archived)
                    ? `Unarchive (${selectedIds.size})`
                    : selectedIds.size > 0
                      ? `Archive (${selectedIds.size})`
                      : "Archive"}
                </Button>
              </>
            }
          />
          </div>

          <ClaimEditDialog claim={editingClaim} onClose={() => setEditingId(null)} codes={denialCodes} users={users} now={now} customFields={effectiveCustomFields} />
        </>
      )}
      <ActionPopupDialog
        claim={actionPopup?.claim ?? null}
        initialAction={actionPopup?.action ?? null}
        onClose={() => setActionPopup(null)}
        onSave={(claim, action, actionDate, comment) => {
          if (updateClaim(claim.id, { action, actionDate, comment: comment || undefined }, currentUser)) {
            toast.success(`Claim ${claim.claimId}: Action set to ${action}`);
          }
        }}
      />
      <AddClaimDialog open={addingClaim} onOpenChange={setAddingClaim} />
    </div>
  );
}
