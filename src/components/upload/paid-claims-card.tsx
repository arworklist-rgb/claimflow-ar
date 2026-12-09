"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, Database, Download, Loader2, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { isClosed, matchPaidRowsForSoftware, type PaidOutcome, type PaidRowResult } from "@/lib/claims";
import { normalizeHeader } from "@/lib/excel/columns";
import { rowsToPaidFileRows } from "@/lib/excel/claims-import";
import { downloadPaidClaimsTemplate } from "@/lib/excel/paid-template";
import { buildPaidClaimsSample } from "@/lib/excel/sample";
import { CLAIM_FILE_RULES } from "@/lib/excel/validate";
import { pluralize } from "@/lib/format";
import { uid, useDemoStore } from "@/lib/store/demo-store";
import { isManualMapping, NOT_MAPPED, resolveColumnField, softwareAliasMap } from "@/lib/templates";
import { useCurrentUser } from "@/lib/store/selectors";
import { PAID_ACTION, type Software } from "@/lib/types";
import { ColumnsHint } from "./columns-hint";
import { FileChip } from "./file-chip";
import { FileDropzone } from "./file-dropzone";
import { PaidResult } from "./paid-result";
import { MissingColumnsNotice, PreviewTable } from "./preview-table";
import { UploadCard } from "./upload-card";
import { useSpreadsheetUpload } from "./use-spreadsheet-upload";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MATCH_BADGES: Record<PaidOutcome, { label: string; tone: string }> = {
  updated: { label: "Will mark Paid and closed", tone: "bg-success-soft text-success" },
  alreadyPaid: { label: "Already paid and closed", tone: "bg-muted text-muted-foreground" },
  notFound: { label: "Not found", tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" },
  multiple: { label: "Multiple matches", tone: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300" },
};

export function PaidClaimsCard({ software }: { software: Software | undefined }) {
  const router = useRouter();
  const claims = useDemoStore((s) => s.claims);
  const users = useDemoStore((s) => s.users);
  const globalCustomFields = useDemoStore((s) => s.customFields);
  const applyPaidClaims = useDemoStore((s) => s.applyPaidClaims);
  const uploader = useCurrentUser().name;
  const targetStatus = software?.paymentDefaultStatus ?? PAID_ACTION;

  const customFields = useMemo(
    () => software?.customFields ?? globalCustomFields,
    [software?.customFields, globalCustomFields],
  );
  const paymentCustomFields = useMemo(
    () => software?.paymentCustomFields ?? [],
    [software?.paymentCustomFields],
  );

  const { paidRequired, paidOptional, paidColumns, paidAliases, paidHeaders } = useMemo(() => {
    const colFor = (keys: string[], labelRe: RegExp, fallback: string) => {
      const match = software?.columns.find((c) => {
        if (c.hidden || isManualMapping(c) || !c.header.trim()) return false;
        const def = resolveColumnField(c, customFields);
        const resolvedKey = def?.key ?? c.field;
        return keys.includes(resolvedKey) || labelRe.test(c.header.trim());
      });
      return match?.header.trim() ?? fallback;
    };

    const patient = colFor(["patientName", "patient"], /^patient(\s*name)?$/i, "Patient Name");
    const dos = colFor(["dos"], /^(service\s*date|dos|date\s*of\s*service)$/i, "Service date");
    const acctNo = colFor(["patientAcctNo", "acctNo"], /^patient\s*acct/i, "Patient Acct No");
    const paymentDate = "Payment Date";
    const transactionBy = colFor(["transactionBy"], /^transaction\s*by$/i, "Transaction By");
    const paidAmount = colFor(["paidAmount"], /^paid\s*amount$/i, "Paid Amount");

    const configuredLabels = paymentCustomFields.map((f) => f.label.trim()).filter(Boolean);
    const canonicalByLower = new Map(configuredLabels.map((l) => [l.toLowerCase(), l]));

    const searchKeyHeaders = (software?.columns ?? [])
      .filter((c) => c.searchKey && !c.hidden)
      .map((c) => {
        const pay = c.paymentHeader?.trim();
        const raw = pay && pay.toLowerCase() !== NOT_MAPPED.toLowerCase() ? pay : c.header.trim();
        return canonicalByLower.get(raw.toLowerCase()) ?? raw;
      })
      .filter((h) => h && !isManualMapping({ header: h }));

    let req: string[];
    let opt: string[];
    if (configuredLabels.length > 0) {
      const configuredSearchKeys = searchKeyHeaders.filter((h) => canonicalByLower.has(h.toLowerCase()));
      req = Array.from(new Set(configuredSearchKeys));
      opt = configuredLabels.filter((l) => !req.includes(l));
    } else {
      req = searchKeyHeaders.length > 0 ? Array.from(new Set(searchKeyHeaders)) : [patient, dos];
      const mappedPaymentHeaders = (software?.columns ?? [])
        .map((c) => c.paymentHeader?.trim() ?? "")
        .filter((h) => h && h.toLowerCase() !== NOT_MAPPED.toLowerCase());
      opt = Array.from(
        new Set([acctNo, paymentDate, transactionBy, paidAmount, ...mappedPaymentHeaders]),
      ).filter((c) => !req.includes(c));
    }
    const cols = [...req, ...opt];
    const baseAliases = software ? softwareAliasMap(software) : {};
    const mergedAliases: Record<string, string[]> = {
      ...baseAliases,
      [patient]: Array.from(new Set([...(baseAliases[patient] ?? []), normalizeHeader(patient), "patientname", "patient"])),
      [dos]: Array.from(new Set([...(baseAliases[dos] ?? []), normalizeHeader(dos), "servicedate", "dos", "dateofservice"])),
      [acctNo]: Array.from(new Set([...(baseAliases[acctNo] ?? []), normalizeHeader(acctNo), "patientacctno", "patientaccountno", "patientaccountnumber"])),
      [paymentDate]: ["paymentdate", "paiddate", "datepaid", "datereceived"],
      [transactionBy]: Array.from(new Set([...(baseAliases[transactionBy] ?? []), normalizeHeader(transactionBy), "transactionby", "transactedby", "postedby"])),
      [paidAmount]: Array.from(new Set([...(baseAliases[paidAmount] ?? []), normalizeHeader(paidAmount), "paidamount", "paid", "amountpaid"])),
    };
    return {
      paidRequired: req,
      paidOptional: opt,
      paidColumns: cols,
      paidAliases: mergedAliases,
      paidHeaders: { patientName: patient, serviceDate: dos, acctNo, paymentDate, transactionBy, paidAmount },
    };
  }, [software, customFields, paymentCustomFields]);

  const upload = useSpreadsheetUpload(CLAIM_FILE_RULES, paidRequired, paidOptional, undefined, paidAliases);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ fileName: string; results: PaidRowResult[] } | null>(null);

  const missingRequired = upload.parsed?.missing ?? [];
  const blocked = missingRequired.length > 0;
  const optionalMissing = paidOptional.filter((c) => upload.parsed && !upload.parsed.columns.includes(c));

  // What each uploaded row would do against the worklist as it is right now.
  const fileRows = useMemo(
    () => (upload.parsed ? rowsToPaidFileRows(upload.parsed.rows, upload.parsed.rowNumbers, paidHeaders) : []),
    [upload.parsed, paidHeaders],
  );
  const previewMatches = useMemo(
    () => matchPaidRowsForSoftware(fileRows, claims, software, customFields, paymentCustomFields),
    [fileRows, claims, software, customFields, paymentCustomFields],
  );

  const handleSample = async () => {
    if (claims.every(isClosed)) {
      toast.info("The worklist has no unpaid claims, so every row in this sample will be “not found”.", {
        description: "Upload a New Worklist sample first to see claims turn Paid and closed.",
      });
    }
    setResult(null);
    await upload.selectFile(await buildPaidClaimsSample(claims, users, software, paymentCustomFields));
  };

  const handleSubmit = async () => {
    if (!upload.file || !upload.parsed) {
      upload.setError("Choose an Excel file to upload.");
      return;
    }
    if (blocked) {
      upload.setError(`This file is missing required columns: ${missingRequired.join(", ")}.`);
      return;
    }

    setSubmitting(true);
    await sleep(900);

    // Match against the latest worklist, not the snapshot from when the file was picked.
    const results = matchPaidRowsForSoftware(
      fileRows,
      useDemoStore.getState().claims,
      software,
      customFields,
      paymentCustomFields,
    );
    const updated = results.filter((r) => r.outcome === "updated").length;
    const notFound = results.filter((r) => r.outcome === "notFound").length;
    applyPaidClaims(
      results,
      {
        id: uid("up"),
        fileName: upload.file.name,
        type: "Paid",
        practiceName: "—",
        rows: results.length,
        uploadedBy: uploader,
        uploadedAt: new Date().toISOString(),
      },
      targetStatus,
    );

    const flagged = results.length - updated;
    const options = {
      description: flagged > 0 ? `${flagged} ${pluralize(flagged, "row")} didn't update — see the details below.` : undefined,
      action: { label: "View worklist", onClick: () => router.push("/worklist") },
    };
    const message = `${updated} ${pluralize(updated, "claim")} updated to ${targetStatus}, ${notFound} not found in worklist`;
    if (updated === 0) toast.warning(message, options);
    else toast.success(message, options);

    setResult({ fileName: upload.file.name, results });
    upload.clear();
    setSubmitting(false);
  };

  return (
    <UploadCard
      tone="green"
      icon={
        <span className="relative">
          <Database className="size-9" strokeWidth={1.5} aria-hidden />
          <CircleCheck className="absolute -right-1.5 -bottom-1 size-4 rounded-full bg-success-soft fill-success text-white" aria-hidden />
        </span>
      }
      title="Paid Claims Submission"
      description={`Upload paid claims to mark matching worklist claims as ${targetStatus}.`}
      footer={
        <>
          <Button variant="outline" size="lg" onClick={() => { upload.clear(); setResult(null); }} disabled={submitting}>
            Clear
          </Button>
          <Button
            size="lg"
            onClick={handleSubmit}
            disabled={submitting}
            className="bg-success text-success-foreground hover:bg-success/90"
          >
            {submitting ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
            {submitting ? "Uploading…" : "Upload Paid Claims"}
          </Button>
        </>
      }
    >
      {result && <PaidResult fileName={result.fileName} results={result.results} targetStatus={targetStatus} onDismiss={() => setResult(null)} />}

      <div className="space-y-2">
        <Label className="text-sm font-semibold">
          Upload Paid Claim File <span className="text-destructive">*</span>
        </Label>
        {upload.file && upload.parsed ? (
          <div className="space-y-4">
            <FileChip file={upload.file} rows={upload.parsed.rows.length} tone="green" onRemove={upload.clear} disabled={submitting} />
            <MissingColumnsNotice
              missing={[...upload.parsed.missing, ...optionalMissing]}
              blocking={blocked}
              blockingText={`${paidRequired.join(" and ")} are required before this file can be uploaded.`}
            />
            <PreviewTable
              expected={paidColumns}
              missing={[...upload.parsed.missing, ...optionalMissing]}
              rows={upload.parsed.rows}
              extra={{
                header: "Worklist match",
                cell: (_row, index) => {
                  const outcome = previewMatches[index]?.outcome ?? "notFound";
                  const badge = MATCH_BADGES[outcome];
                  const label = outcome === "updated" ? `Will mark ${targetStatus}` : badge.label;
                  return (
                    <Badge variant="secondary" className={`rounded-full border-transparent text-[11px] font-semibold ${badge.tone}`}>
                      {label}
                    </Badge>
                  );
                },
              }}
            />
            {upload.error && (
              <p role="alert" className="text-sm text-destructive">
                {upload.error}
              </p>
            )}
          </div>
        ) : (
          <FileDropzone
            tone="green"
            rules={CLAIM_FILE_RULES}
            onFile={(file) => {
              setResult(null);
              upload.selectFile(file);
            }}
            busy={upload.parsing}
            disabled={submitting}
            error={upload.error}
            footer={
              <div className="mt-4 space-y-4">
                <ColumnsHint
                  required={paidRequired}
                  optional={paidOptional}
                  title={software ? `Columns ${software.name} paid files need` : undefined}
                />
                <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-center">
                  <button
                    type="button"
                    onClick={() => downloadPaidClaimsTemplate(software, paymentCustomFields)}
                    className="inline-flex items-center gap-1.5 rounded text-xs font-semibold text-success hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <Download className="size-3.5" aria-hidden /> Download template
                  </button>
                  <button
                    type="button"
                    onClick={handleSample}
                    disabled={upload.parsing}
                    className="inline-flex items-center gap-1.5 rounded text-xs font-semibold text-success hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
                  >
                    <Sparkles className="size-3.5" aria-hidden /> Try with a sample file
                  </button>
                </div>
              </div>
            }
          />
        )}
      </div>
    </UploadCard>
  );
}
