import { describe, expect, it } from "vitest";
import { ageInDays, bucketOfAge, matchPaidRowsForSoftware } from "@/lib/claims";
import { validateDefaultPassword } from "@/components/settings/users-roles-view";
import { rowsToClaims } from "../claims-import";
import { matchColumn } from "../columns";
import type { Claim, CustomField, Practice, Software } from "@/lib/types";

describe("CUREMD upload matching and claims import", () => {
  it("matches CUREMD headers (Account, Patient, Service, Billed) against software columns", () => {
    const expected = ["Account No", "Patient Name", "Responsible", "Provider", "Service Date", "Billed Date", "Procedure", "Charge", "Balance"];
    const softwareAliases: Record<string, string[]> = {};

    expect(matchColumn("Account", expected, softwareAliases)).toBe("Account No");
    expect(matchColumn("Patient", expected, softwareAliases)).toBe("Patient Name");
    expect(matchColumn("Service", expected, softwareAliases)).toBe("Service Date");
    expect(matchColumn("Billed", expected, softwareAliases)).toBe("Billed Date");
  });

  it("imports all 5 CUREMD rows even when the file has no Claim No column", () => {
    const practice: Practice = {
      id: "p-family",
      code: "PR-1004",
      name: "Family Practice",
      softwareId: "sw-curemd",
      status: "Active",
      userIds: [],
      createdAt: "2026-12-01T00:00:00.000Z",
    };
    const customFields: CustomField[] = [
      { id: "cf-claim-no", key: "claimId", label: "Claim No", type: "text" },
      { id: "cf-1", key: "x_acct", label: "Account No", type: "text" },
      { id: "cf-2", key: "x_pat", label: "Patient Name", type: "text" },
      { id: "cf-3", key: "x_resp", label: "Responsible", type: "text" },
      { id: "cf-4", key: "x_prov", label: "Provider", type: "text" },
      { id: "cf-5", key: "x_dos", label: "Service Date", type: "date" },
      { id: "cf-6", key: "x_billed", label: "Billed Date", type: "date" },
      { id: "cf-7", key: "x_cpt", label: "Procedure", type: "text" },
      { id: "cf-8", key: "x_chg", label: "Charge", type: "currency" },
      { id: "cf-9", key: "x_bal", label: "Balance", type: "currency" },
    ];
    const software: Software = {
      id: "sw-curemd",
      name: "CUREMD",
      status: "Active",
      customFields,
      columns: [
        { id: "c0", header: "Claim No", aliases: [], field: "claimId", required: false },
        { id: "c1", header: "Account No", aliases: [], field: "x_acct", required: false },
        { id: "c2", header: "Patient Name", aliases: [], field: "x_pat", required: false },
        { id: "c3", header: "Responsible", aliases: [], field: "x_resp", required: false },
        { id: "c4", header: "Provider", aliases: [], field: "x_prov", required: false },
        { id: "c5", header: "Service Date", aliases: [], field: "x_dos", required: false },
        { id: "c6", header: "Billed Date", aliases: [], field: "x_billed", required: false },
        { id: "c7", header: "Procedure", aliases: [], field: "x_cpt", required: false },
        { id: "c8", header: "Charge", aliases: [], field: "x_chg", required: false },
        { id: "c9", header: "Balance", aliases: [], field: "x_bal", required: false },
      ],
    };

    const rows: Record<string, string>[] = [
      { "Account No": "6693", "Patient Name": "Abrams, test", Responsible: "Blue cross medicare advantage", Provider: "ABC", "Service Date": "11/09/2026", "Billed Date": "12/03/2026", Procedure: "93010", Charge: "25.00", Balance: "25.00" },
      { "Account No": "626", "Patient Name": "Ahmed, Test", Responsible: "BLUE CROSS COMMUNITY HEALTH PL", Provider: "ABC", "Service Date": "11/09/2026", "Billed Date": "12/03/2026", Procedure: "93010", Charge: "25.00", Balance: "25.00" },
      { "Account No": "7198", "Patient Name": "Albashaireh, Test", Responsible: "BLUE CROSS COMMUNITY HEALTH PL", Provider: "ABC", "Service Date": "11/09/2026", "Billed Date": "12/03/2026", Procedure: "93010", Charge: "25.00", Balance: "25.00" },
      { "Account No": "2741", "Patient Name": "ANASENES, Test", Responsible: "MUTUAL OF OMAHA", Provider: "ABC", "Service Date": "11/13/2026", "Billed Date": "11/26/2026", Procedure: "99214, 93306, 93000", Charge: "851.04", Balance: "71.98" },
      { "Account No": "2731", "Patient Name": "ANDERSON, Test", Responsible: "UNITED HEALTH CARE", Provider: "ABC", "Service Date": "03/23/2026", "Billed Date": "11/27/2026", Procedure: "93294, 93296", Charge: "124.87", Balance: "124.87" },
    ];

    const result = rowsToClaims(rows, practice, "up-test12", software, customFields);
    expect(result.skipped).toBe(0);
    expect(result.claims).toHaveLength(5);
    expect(result.claims[0]).toMatchObject({
      patientName: "Abrams, test",
      account: "6693",
      dos: "2026-11-09",
      billedDate: "2026-12-03",
      billedAmount: 25,
      balance: 25,
    });
    expect(typeof result.claims[0].aging).toBe("number");
    expect(result.claims[3].balance).toBe(71.98);
  });

  it("matches paid rows using Search Key Fields, collects Payment Template Field updates, and flags notFound rows", () => {
    const claimFields: CustomField[] = [
      { id: "cf-1", key: "x_acct", label: "Account No", type: "text" },
      { id: "cf-2", key: "x_dos", label: "Service Date", type: "date" },
      { id: "cf-3", key: "x_paid", label: "Paid Amount", type: "currency" },
    ];
    const paymentFields: CustomField[] = [
      { id: "pf-1", key: "p_acct", label: "Pay Acct", type: "text" },
      { id: "pf-2", key: "p_dos", label: "Pay DOS", type: "date" },
      { id: "pf-3", key: "p_amt", label: "Paid Amt", type: "currency" },
    ];
    const software: Software = {
      id: "sw-curemd",
      name: "CUREMD",
      status: "Active",
      customFields: claimFields,
      paymentCustomFields: paymentFields,
      columns: [
        { id: "c1", header: "Account No", paymentHeader: "Pay Acct", aliases: [], field: "x_acct", required: false, searchKey: true },
        { id: "c2", header: "Service Date", paymentHeader: "Pay DOS", aliases: [], field: "x_dos", required: false, searchKey: true },
        { id: "c3", header: "Paid Amount", paymentHeader: "Paid Amt", aliases: [], field: "x_paid", required: false, searchKey: false },
      ],
    };
    const claims: Claim[] = [
      {
        id: "clm-1",
        claimId: "CLM-1",
        patientName: "Abrams, test",
        account: "6693",
        claimDate: "2026-11-09",
        responsible: "BCBS",
        provider: "ABC",
        dos: "2026-11-09",
        billedDate: "2026-12-03",
        cpt: "93010",
        billedAmount: 25,
        denialCodes: [],
        practiceId: "p-family",
        practiceName: "Family Practice",
        action: "New",
        extra: { x_acct: "6693", x_dos: "2026-11-09" },
      },
    ];

    const results = matchPaidRowsForSoftware(
      [
        {
          rowNumber: 2,
          acctNo: "",
          patientName: "",
          serviceDate: "",
          paymentDate: "",
          transactionBy: "",
          raw: { "Pay Acct": "6693", "Pay DOS": "11/09/2026", "Paid Amt": "$25.00" },
        },
        {
          rowNumber: 3,
          acctNo: "",
          patientName: "",
          serviceDate: "",
          paymentDate: "",
          transactionBy: "",
          raw: { "Pay Acct": "9999", "Pay DOS": "11/09/2026", "Paid Amt": "$10.00" },
        },
      ],
      claims,
      software,
      claimFields,
      paymentFields,
    );

    expect(results[0].outcome).toBe("updated");
    expect(results[0].claimId).toBe("clm-1");
    expect(results[0].extraUpdates).toMatchObject({
      x_acct: "6693",
      x_dos: "2026-11-09",
      x_paid: "25",
      p_acct: "6693",
      p_dos: "2026-11-09",
      p_amt: "25",
    });
    expect(results[1].outcome).toBe("notFound");
    expect(results[1].reason).toBe("Not found");
  });

  it("does not skip rows when a field with key claimId was renamed to Account No", () => {
    const practice: Practice = {
      id: "p-family",
      code: "PR-1004",
      name: "Family Practice",
      softwareId: "sw-curemd",
      status: "Active",
      userIds: [],
      createdAt: "2026-12-01T00:00:00.000Z",
    };
    const customFields: CustomField[] = [
      { id: "cf-renamed", key: "claimId", label: "Account No", type: "text" },
      { id: "cf-pat", key: "x_pat", label: "Patient Name", type: "text" },
    ];
    const software: Software = {
      id: "sw-curemd",
      name: "CUREMD",
      status: "Active",
      customFields,
      columns: [
        { id: "c1", header: "Account No", aliases: [], field: "claimId", required: false },
        { id: "c2", header: "Patient Name", aliases: [], field: "x_pat", required: false },
      ],
    };

    const result = rowsToClaims(
      [
        { "Account No": "6693", "Patient Name": "Abrams, test" },
        { "Account No": "626", "Patient Name": "Ahmed, Test" },
      ],
      practice,
      "up-rename",
      software,
      customFields,
    );

    expect(result.skipped).toBe(0);
    expect(result.claims).toHaveLength(2);
    expect(result.claims[0]).toMatchObject({ account: "6693", patientName: "Abrams, test" });
    expect(result.claims[0].claimId).toMatch(/^CLM-/);
  });

  it("calculates live aging from Date of Service and current date", () => {
    const now = Date.UTC(2026, 11, 8);
    const claim = {
      id: "clm-age",
      claimId: "CLM-AGE",
      patientName: "Test",
      claimDate: "2026-11-01",
      responsible: "BCBS",
      provider: "ABC",
      dos: "2026-11-08",
      billedDate: "2026-11-09",
      aging: 5, // stale value should be overridden by live DOS calculation
      cpt: "99213",
      billedAmount: 100,
      denialCodes: [],
      practiceId: "p-1",
      practiceName: "Family Practice",
      action: "New" as const,
    };
    expect(ageInDays(claim, now)).toBe(30);
    expect(bucketOfAge(0)).toBe("0-30");
    expect(bucketOfAge(30)).toBe("0-30");
    expect(bucketOfAge(31)).toBe("31-60");
    expect(bucketOfAge(60)).toBe("31-60");
    expect(bucketOfAge(61)).toBe("61-90");
    expect(bucketOfAge(90)).toBe("61-90");
    expect(bucketOfAge(91)).toBe("91-120");
    expect(bucketOfAge(120)).toBe("91-120");
    expect(bucketOfAge(121)).toBe("120+");
  });

  it("validates default password rules (8-10 chars, 1 upper, 1 digit, 1 special)", () => {
    expect(validateDefaultPassword("Pass123!")).toBeNull();
    expect(validateDefaultPassword("short1!")).not.toBeNull();
    expect(validateDefaultPassword("TooLongPass1!")).not.toBeNull();
    expect(validateDefaultPassword("lowercase1!")).not.toBeNull();
    expect(validateDefaultPassword("NoDigits!!")).not.toBeNull();
    expect(validateDefaultPassword("NoSpecial1")).not.toBeNull();
  });
});
