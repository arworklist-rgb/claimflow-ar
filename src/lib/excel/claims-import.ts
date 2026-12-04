import type { Claim, CustomField, Practice, Software } from "@/lib/types";
import { DEFAULT_ACTION } from "@/lib/types";
import type { PaidFileRow } from "@/lib/claims";
import { uid } from "@/lib/store/demo-store";
import { resolveColumnField, shownColumns } from "@/lib/templates";
import { normalizeDate, parseAmount } from "./parse";

/** A whole number of days from a cell, or undefined when blank / not a number (the app then calculates it). */
function parseDays(value: string | undefined): number | undefined {
  const n = Number.parseFloat((value ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : undefined;
}

const BUILT_IN_BY_LABEL: Array<[RegExp, string]> = [
  [/^patient\s*name$|^patient$/i, "patientName"],
  [/^claim\s*(no|number|id)$/i, "claimId"],
  [/^claim\s*date$/i, "claimDate"],
  [/^(service\s*date|dos|date\s*of\s*service)$/i, "dos"],
  [/^billed\s*date$/i, "billedDate"],
  [/^(payer\s*name|payer|responsible|insurance)$/i, "responsible"],
  [/^provider$/i, "provider"],
  [/^(account\s*no|account\s*number|account)$/i, "account"],
  [/^patient\s*acct\s*no$/i, "patientAcctNo"],
  [/^(procedure|cpt)$/i, "cpt"],
  [/^(charge|billed\s*amount)$/i, "billedAmount"],
  [/^balance$/i, "balance"],
  [/^paid\s*amount$/i, "paidAmount"],
  [/^aging$/i, "aging"],
];

function inferBuiltInKey(label: string): string | undefined {
  const trimmed = label.trim();
  return BUILT_IN_BY_LABEL.find(([re]) => re.test(trimmed))?.[1];
}

function formatByType(raw: string, type: CustomField["type"]): string {
  switch (type) {
    case "date":
      return normalizeDate(raw);
    case "currency":
      return String(parseAmount(raw) ?? raw);
    case "days":
      return String(parseDays(raw) ?? raw);
    default:
      return raw;
  }
}

/**
 * Convert parsed rows into claims using the chosen billing software's template: each column's value goes to the
 * mapped Template Field and its Worklist Column key. Claim No is kept as typed (text, leading zeros intact); if the
 * template includes a Claim No column, rows without one are skipped.
 */
export function rowsToClaims(
  rows: Record<string, string>[],
  practice: Practice,
  uploadId: string,
  software: Software,
  customFields: CustomField[],
): { claims: Claim[]; skipped: number } {
  const claims: Claim[] = [];
  let skipped = 0;
  const cols = shownColumns(software);
  const hasClaimNoCol = cols.some((col) => {
    const def = resolveColumnField(col, customFields);
    return (def?.key ?? inferBuiltInKey(col.header) ?? col.field) === "claimId";
  });

  rows.forEach((row, idx) => {
    const v: Record<string, string> = {};
    const extra: Record<string, string> = {};

    for (const col of cols) {
      const raw = row[col.header]?.trim();
      if (!raw) continue;
      const def = resolveColumnField(col, customFields);
      const formatted = def ? formatByType(raw, def.type) : raw;

      // Always store under the Worklist Column key and resolved Template Field key so WorklistView finds it.
      if (col.field && !(col.field in extra)) extra[col.field] = formatted;
      if (def && !(def.key in extra)) extra[def.key] = formatted;

      const builtInKey = (def?.builtIn ? def.key : inferBuiltInKey(def?.label ?? col.header)) ?? (!def ? col.field : undefined);
      if (builtInKey && !(builtInKey in v)) v[builtInKey] = raw;
    }

    const claimId = v.claimId?.trim() || (!hasClaimNoCol ? `CLM-${uploadId.slice(-4).toUpperCase()}-${idx + 1}` : "");
    if (!claimId) {
      skipped++;
      return;
    }

    claims.push({
      id: uid("clm"),
      claimId,
      patientName: v.patientName ?? "",
      account: v.account || undefined,
      patientAcctNo: v.patientAcctNo || undefined,
      claimDate: normalizeDate(v.claimDate),
      responsible: v.responsible ?? "",
      provider: v.provider ?? "",
      dos: normalizeDate(v.dos),
      billedDate: normalizeDate(v.billedDate),
      aging: parseDays(v.aging),
      cpt: v.cpt ?? "",
      billedAmount: parseAmount(v.billedAmount) ?? 0,
      balance: parseAmount(v.balance),
      paidAmount: parseAmount(v.paidAmount),
      denialCodes: [],
      practiceId: practice.id,
      practiceName: practice.name,
      action: DEFAULT_ACTION,
      uploadId,
      softwareId: software.id,
      extra: Object.keys(extra).length ? extra : undefined,
    });
  });
  return { claims, skipped };
}

export interface PaidFileColumnHeaders {
  acctNo?: string;
  patientName?: string;
  serviceDate?: string;
  paymentDate?: string;
  transactionBy?: string;
  paidAmount?: string;
}

function readRowField(row: Record<string, string>, candidates: Array<string | undefined>): string {
  for (const key of candidates) {
    if (key && row[key] !== undefined) return row[key];
  }
  const lowerCandidates = candidates.filter((c): c is string => Boolean(c)).map((c) => c.trim().toLowerCase());
  for (const [k, v] of Object.entries(row)) {
    if (lowerCandidates.includes(k.trim().toLowerCase())) return v;
  }
  return "";
}

/** Convert parsed "Paid Claim" rows into rows the matcher understands (raw values; the matcher normalizes). */
export function rowsToPaidFileRows(
  rows: Record<string, string>[],
  rowNumbers: number[],
  headers?: PaidFileColumnHeaders,
): PaidFileRow[] {
  return rows.map((row, i) => ({
    rowNumber: rowNumbers[i] ?? i + 2,
    acctNo: readRowField(row, [headers?.acctNo, "Patient Acct No"]),
    patientName: readRowField(row, [headers?.patientName, "Patient Name", "Patient"]),
    serviceDate: readRowField(row, [headers?.serviceDate, "Service date", "Service Date", "DOS"]),
    paymentDate: readRowField(row, [headers?.paymentDate, "Payment Date"]),
    transactionBy: readRowField(row, [headers?.transactionBy, "Transaction By"]),
    paidAmount: parseAmount(readRowField(row, [headers?.paidAmount, "Paid Amount"])),
  }));
}
