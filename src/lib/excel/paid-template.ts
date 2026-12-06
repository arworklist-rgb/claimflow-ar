import { inferBuiltInKey } from "@/lib/templates";
import type { CustomField, FieldType, Software } from "@/lib/types";
import { exampleValue } from "./software-template";
import type { StyledColumn } from "./write";
import { buildStyledWorkbookFile, downloadFile } from "./write";

const DATE = "mm/dd/yyyy";
const MONEY = "$#,##0.00";
const TEXT_IDS = new Set(["claimId", "cpt", "patientAcctNo", "account"]);

function styledColumnForPaymentField(f: CustomField): StyledColumn {
  const builtIn = inferBuiltInKey(f.label);
  if (builtIn && TEXT_IDS.has(builtIn)) return { header: f.label, width: 16, numFmt: "@" };
  const fmt: Record<FieldType, Pick<StyledColumn, "width" | "numFmt">> = {
    date: { width: 14, numFmt: DATE },
    currency: { width: 14, numFmt: MONEY },
    days: { width: 12, numFmt: "0" },
    text: { width: builtIn === "patientName" ? 24 : 20 },
  };
  return { header: f.label, ...fmt[f.type] };
}

/** The client's Paid Claim template: same columns, same order, green header row. */
export const PAID_TEMPLATE_COLUMNS: StyledColumn[] = [
  { header: "Patient Acct No", width: 16, numFmt: "@" },
  { header: "Patient Name", width: 24 },
  { header: "Service date", width: 14, numFmt: DATE },
  { header: "Payment Date", width: 14, numFmt: DATE },
  { header: "Transaction By", width: 20 },
  { header: "Paid Amount", width: 14, numFmt: MONEY },
];

export function paidTemplateColumns(paymentCustomFields?: CustomField[]): StyledColumn[] {
  if (paymentCustomFields && paymentCustomFields.length > 0) {
    return paymentCustomFields.map(styledColumnForPaymentField);
  }
  return PAID_TEMPLATE_COLUMNS;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Blank paid-claim template with one example row matching the software's Payment Template Fields. */
export async function downloadPaidClaimsTemplate(software?: Software, paymentCustomFields?: CustomField[]) {
  if (paymentCustomFields && paymentCustomFields.length > 0) {
    const cols = paidTemplateColumns(paymentCustomFields);
    const row = paymentCustomFields.map((f) =>
      exampleValue(inferBuiltInKey(f.label) ?? f.key, f.type, f.label),
    );
    const prefix = software ? `${slug(software.name)}_` : "";
    const file = await buildStyledWorkbookFile(`${prefix}paid_claim_template.xlsx`, "Paid Claims", cols, [row]);
    downloadFile(file);
    return;
  }
  const file = await buildStyledWorkbookFile("paid_claim_template.xlsx", "Paid Claims", PAID_TEMPLATE_COLUMNS, [
    ["38226", "Adam Sote", new Date(Date.UTC(2026, 0, 19)), new Date(Date.UTC(2026, 1, 12)), "Ananya Kapoor", 152.4],
  ]);
  downloadFile(file);
}
