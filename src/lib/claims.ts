import { normalizeDate } from "@/lib/dates";
import { parseAmount } from "@/lib/excel/parse";
import { claimFieldText, inferBuiltInKey, NOT_MAPPED, resolveColumnField } from "@/lib/templates";
import { PAID_ACTION, type Claim, type CustomField, type FieldType, type Software, type SoftwareColumn } from "@/lib/types";

export type BucketId = "0-30" | "31-60" | "61-90" | "91-120" | "120+";

export const BUCKETS: { id: BucketId; label: string; short: string; min: number; max: number | null }[] = [
  { id: "0-30", label: "0–30 Days", short: "0–30 Days", min: 0, max: 30 },
  { id: "31-60", label: "31–60 Days", short: "31–60 Days", min: 31, max: 60 },
  { id: "61-90", label: "61–90 Days", short: "61–90 Days", min: 61, max: 90 },
  { id: "91-120", label: "91–120 Days", short: "91–120 Days", min: 91, max: 120 },
  { id: "120+", label: "120+ Days", short: "120+ Days", min: 121, max: null },
];

export const isClosed = (c: Claim) => c.action === PAID_ACTION;

/** Outstanding balance: the file's balance (or the charge), and nothing once the claim is Paid and closed. */
export const balanceOf = (c: Claim) => (isClosed(c) ? 0 : (c.balance ?? c.billedAmount));

/** Live aging in whole days from Date of Service (`c.dos`) and `now` (falling back to extra DOS / billed / claim date). */
export function ageInDays(c: Claim, now = Date.now(), dosFallback?: string): number | null {
  const extraDos =
    dosFallback ||
    c.extra?.dos ||
    c.extra?.["Date of Service"] ||
    c.extra?.["Service Date"] ||
    c.extra?.["Service date"];
  const rawDate = c.dos || extraDos || c.billedDate || c.claimDate;
  const norm = normalizeDate(rawDate);
  const t = Date.parse(norm || rawDate);
  if (!Number.isNaN(t)) return Math.max(0, Math.floor((now - t) / 86_400_000));
  if (c.aging !== undefined && Number.isFinite(c.aging)) return Math.max(0, Math.round(c.aging));
  return null;
}

/** Map claim age in days into the 5 AR aging buckets (0-30, 31-60, 61-90, 91-120, 120+). */
export function bucketOfAge(age: number | null): BucketId {
  if (age === null || age <= 30) return "0-30";
  if (age <= 60) return "31-60";
  if (age <= 90) return "61-90";
  if (age <= 120) return "91-120";
  return "120+";
}

export const bucketShort = (id: BucketId) => BUCKETS.find((b) => b.id === id)!.short;

/** Entries the team made themselves; automatic ones (AR assignment) don't count as working the claim. */
const teamEvents = (c: Claim) => (c.history ?? []).filter((e) => !e.system);

export function lastWorkedAt(c: Claim): string | undefined {
  return teamEvents(c)[0]?.at;
}

/** Open claims nobody has touched yet. */
export const isNotWorked = (c: Claim) => c.action === "New" && teamEvents(c).length === 0;

// ---------------------------------------------------------------------------
// Paid-claims matching
//
// To change how a paid file is matched to the worklist, edit `claimsForPaidRow`
// (the match key). `normalizeName` and `normalizeAcctNo` are its building blocks.
// ---------------------------------------------------------------------------

/** One data row of the client's Paid Claim file. Values are as typed; matching normalizes them. */
export interface PaidFileRow {
  /** Row number in the spreadsheet. */
  rowNumber: number;
  acctNo: string;
  patientName: string;
  serviceDate: string;
  paymentDate: string;
  transactionBy: string;
  paidAmount?: number;
  /** Original parsed cell values keyed by canonical header. */
  raw?: Record<string, string>;
}

export type PaidOutcome = "updated" | "alreadyPaid" | "notFound" | "multiple";

export interface PaidRowResult {
  row: PaidFileRow;
  outcome: PaidOutcome;
  /** Human-readable explanation, set for every outcome except "updated". */
  reason?: string;
  /** The worklist claim to mark Paid and closed (only for "updated"). */
  claimId?: string;
  /** Extra field updates mapped from Payment Template Fields. */
  extraUpdates?: Record<string, string>;
}

/** Account numbers compare as text without surrounding spaces or leading zeros ("038226" == 38226). */
export function normalizeAcctNo(value: string | undefined): string {
  const v = (value ?? "").trim().replace(/\.0+$/, ""); // Excel numbers can arrive as "38226.0"
  return v.replace(/^0+(?=.)/, "").toLowerCase();
}

/** Case, spacing, punctuation and "Last, First" order don't matter: "SOTE, Adam " == "adam sote". */
export function normalizeName(name: string | undefined): string {
  const n = (name ?? "").trim();
  const ordered = n.includes(",") ? n.split(",").reverse().join(" ") : n;
  return ordered
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

/**
 * The match key: Patient Name + Service date. When the worklist claim has a Patient Acct No
 * (old data, manual entry) and the file gives one too, the two must agree.
 */
export function claimsForPaidRow(row: PaidFileRow, claims: Claim[]): Claim[] {
  const name = normalizeName(row.patientName);
  const dos = normalizeDate(row.serviceDate);
  const acct = normalizeAcctNo(row.acctNo);
  if (!name || !dos) return [];
  return claims.filter(
    (c) =>
      normalizeName(c.patientName) === name &&
      normalizeDate(c.dos) === dos &&
      (!acct || !c.patientAcctNo || normalizeAcctNo(c.patientAcctNo) === acct),
  );
}

/**
 * Decide what each row of a paid file does to the worklist. Pure: nothing is changed here.
 * Every row in the file counts as paid. A row that matches several claims updates none of them.
 */
export function matchPaidRows(rows: PaidFileRow[], claims: Claim[]): PaidRowResult[] {
  const used = new Set<string>();
  return rows.map((row): PaidRowResult => {
    const matches = claimsForPaidRow(row, claims);
    if (matches.length === 0) return { row, outcome: "notFound", reason: "Not found" };
    if (matches.length > 1) return { row, outcome: "multiple", reason: "Multiple matches" };
    const [claim] = matches;
    if (isClosed(claim) || used.has(claim.id)) return { row, outcome: "alreadyPaid", reason: "Already paid and closed" };
    used.add(claim.id);
    return { row, outcome: "updated", claimId: claim.id };
  });
}

function readRawInsensitive(raw: Record<string, string> | undefined, header: string): string {
  if (!raw || !header) return "";
  if (raw[header] !== undefined) return raw[header].trim();
  const lower = header.trim().toLowerCase();
  for (const [k, v] of Object.entries(raw)) {
    if (k.trim().toLowerCase() === lower) return v.trim();
  }
  return "";
}

function readClaimColValue(claim: Claim, col: SoftwareColumn, customFields: CustomField[]): string {
  const def = resolveColumnField(col, customFields);
  const direct = claim.extra?.[col.field] ?? (def ? claim.extra?.[def.key] : undefined);
  if (direct !== undefined && direct !== "") return direct;
  if (def) {
    const byDef = claimFieldText(claim, def.key);
    if (byDef) return byDef;
  }
  const builtInKey = inferBuiltInKey(def?.label ?? col.header);
  return builtInKey ? claimFieldText(claim, builtInKey) : claimFieldText(claim, col.field);
}

function valuesMatch(fileVal: string, claimVal: string, type: FieldType, keyHint?: string): boolean {
  if (!fileVal || !claimVal) return false;
  if (type === "date") {
    const a = normalizeDate(fileVal);
    const b = normalizeDate(claimVal);
    return Boolean(a && b && a === b);
  }
  if (keyHint === "patientName") return normalizeName(fileVal) === normalizeName(claimVal);
  if (keyHint === "account" || keyHint === "patientAcctNo" || keyHint === "claimId") {
    return normalizeAcctNo(fileVal) === normalizeAcctNo(claimVal);
  }
  if (type === "currency" || type === "days") {
    const a = Number.parseFloat(fileVal.replace(/[^0-9.-]/g, ""));
    const b = Number.parseFloat(claimVal.replace(/[^0-9.-]/g, ""));
    return Number.isFinite(a) && Number.isFinite(b) && a === b;
  }
  return fileVal.trim().toLowerCase() === claimVal.trim().toLowerCase();
}

function formatPaymentValue(raw: string, type: FieldType): string {
  if (type === "date") return normalizeDate(raw);
  if (type === "currency") return String(parseAmount(raw) ?? raw);
  if (type === "days") {
    const n = Number.parseFloat(raw.replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? String(Math.max(0, Math.round(n))) : raw;
  }
  return raw;
}

/**
 * Match paid file rows against the worklist using the software's flagged Search Key Field(s)
 * (or Patient Name + Service date when none are flagged) and collect Payment Template Field updates.
 */
export function matchPaidRowsForSoftware(
  rows: PaidFileRow[],
  claims: Claim[],
  software: Software | undefined,
  customFields: CustomField[],
  paymentCustomFields: CustomField[],
): PaidRowResult[] {
  if (!software) return matchPaidRows(rows, claims);
  const searchKeyCols = software.columns.filter((c) => c.searchKey && !c.hidden);
  const paymentMappedCols = software.columns.filter(
    (c) => c.paymentHeader && c.paymentHeader.trim().toLowerCase() !== NOT_MAPPED.toLowerCase(),
  );

  const used = new Set<string>();
  return rows.map((row): PaidRowResult => {
    let matches: Claim[];
    if (searchKeyCols.length > 0 && row.raw) {
      const keyPairs = searchKeyCols.map((col) => {
        const payHeader =
          col.paymentHeader && col.paymentHeader.trim().toLowerCase() !== NOT_MAPPED.toLowerCase()
            ? col.paymentHeader
            : col.header;
        const fileVal = readRawInsensitive(row.raw, payHeader) || readRawInsensitive(row.raw, col.header);
        const def = resolveColumnField(col, customFields);
        const payDef = paymentCustomFields.find(
          (f) => f.label.trim().toLowerCase() === payHeader.trim().toLowerCase(),
        );
        const type: FieldType = payDef?.type ?? def?.type ?? "text";
        const keyHint = def?.builtIn ? def.key : inferBuiltInKey(def?.label ?? col.header);
        return { col, fileVal, type, keyHint };
      });
      if (keyPairs.some((kp) => !kp.fileVal)) {
        matches = [];
      } else {
        matches = claims.filter((c) =>
          keyPairs.every(({ col, fileVal, type, keyHint }) =>
            valuesMatch(fileVal, readClaimColValue(c, col, customFields), type, keyHint),
          ),
        );
      }
    } else {
      matches = claimsForPaidRow(row, claims);
    }

    if (matches.length === 0) return { row, outcome: "notFound", reason: "Not found" };
    if (matches.length > 1) return { row, outcome: "multiple", reason: "Multiple matches" };
    const [claim] = matches;
    if (isClosed(claim) || used.has(claim.id)) return { row, outcome: "alreadyPaid", reason: "Already paid and closed" };
    used.add(claim.id);

    const extraUpdates: Record<string, string> = {};
    let paidAmountOverride: number | undefined;
    let transactionByOverride: string | undefined;
    let paymentDateOverride: string | undefined;

    for (const col of paymentMappedCols) {
      const payHeader = col.paymentHeader!.trim();
      const rawVal = readRawInsensitive(row.raw, payHeader);
      if (!rawVal) continue;
      const payDef = paymentCustomFields.find(
        (f) => f.label.trim().toLowerCase() === payHeader.toLowerCase(),
      );
      const claimDef = resolveColumnField(col, customFields);
      const formatted = formatPaymentValue(rawVal, payDef?.type ?? claimDef?.type ?? "text");
      if (col.field) extraUpdates[col.field] = formatted;
      if (claimDef) extraUpdates[claimDef.key] = formatted;
      if (payDef) extraUpdates[payDef.key] = formatted;

      const builtInHint = inferBuiltInKey(payHeader) ?? inferBuiltInKey(claimDef?.label ?? col.header);
      if (builtInHint === "paidAmount" || /^(paid\s*amount|amount)$/i.test(payHeader)) {
        paidAmountOverride = parseAmount(rawVal);
      } else if (/transaction\s*by/i.test(payHeader)) {
        transactionByOverride = rawVal;
      } else if (/^(payment\s*date|paid\s*date|dated)$/i.test(payHeader)) {
        paymentDateOverride = rawVal;
      }
    }

    const updatedRow: PaidFileRow = {
      ...row,
      ...(paidAmountOverride !== undefined ? { paidAmount: paidAmountOverride } : {}),
      ...(transactionByOverride !== undefined ? { transactionBy: transactionByOverride } : {}),
      ...(paymentDateOverride !== undefined ? { paymentDate: paymentDateOverride } : {}),
    };

    return {
      row: updatedRow,
      outcome: "updated",
      claimId: claim.id,
      ...(Object.keys(extraUpdates).length > 0 ? { extraUpdates } : {}),
    };
  });
}

export function summarizePaidResults(results: PaidRowResult[]) {
  const count = (o: PaidOutcome) => results.filter((r) => r.outcome === o).length;
  return {
    updated: count("updated"),
    alreadyPaid: count("alreadyPaid"),
    notFound: count("notFound"),
    multiple: count("multiple"),
  };
}

/** The most recent comment the team left on a claim (automatic assignment notes don't count). */
export function latestComment(c: Claim): string {
  return (c.history ?? []).find((e) => !e.system && e.comment)?.comment ?? "";
}
