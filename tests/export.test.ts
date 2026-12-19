import { describe, expect, it } from "vitest";
import {
  exportAuditLogToCsv,
  exportComplianceBundleToJson,
  exportComplianceReportToCsv,
} from "../src/core/export";
import type { AuditLogEntry, PageApprovalRecord } from "../src/core/types";

describe("ClearApprove Compliance Export", () => {
  const sampleEntries: AuditLogEntry[] = [
    {
      id: "aud-1",
      timestamp: "2026-12-19T12:00:00.000Z",
      pageId: "1001",
      pageTitle: 'Security "Core", Policy',
      spaceKey: "SEC",
      pageVersion: 2,
      actorAccountId: "acc-1",
      actorDisplayName: "Alice Silva",
      action: "APPROVED",
      fromState: "IN_REVIEW",
      toState: "APPROVED",
      comment: "=CMD|unsafe formula",
    },
  ];

  const sampleRecords: PageApprovalRecord[] = [
    {
      pageId: "1001",
      pageTitle: "Security Policy",
      spaceKey: "SEC",
      workflowId: "tpl-iso27001-policy",
      state: "APPROVED",
      currentStageIndex: 1,
      currentVersion: 2,
      approvedVersion: 2,
      approvedAt: "2026-12-19T12:00:00.000Z",
      expiresAt: "2027-12-19T12:00:00.000Z",
      decisions: [],
      readConfirmations: [
        {
          accountId: "acc-2",
          displayName: "Bob Costa",
          pageVersion: 2,
          confirmedAt: "2026-12-19T12:05:00.000Z",
        },
      ],
      updatedAt: "2026-12-19T12:05:00.000Z",
    },
  ];

  it("exports audit log CSV with RFC 4180 quoting and formula injection protection", () => {
    const csv = exportAuditLogToCsv(sampleEntries);
    const lines = csv.split("\n");
    expect(lines.length).toBe(2);
    expect(lines[1]).toContain('"Security ""Core"", Policy"');
    expect(lines[1]).toContain("'=CMD|unsafe formula");
  });

  it("exports compliance report CSV and ISO 27001 JSON bundle", () => {
    const csv = exportComplianceReportToCsv(sampleRecords);
    expect(csv).toContain("Space Key,Page ID,Page Title");
    expect(csv).toContain("SEC,1001,Security Policy");

    const jsonStr = exportComplianceBundleToJson(
      sampleEntries,
      sampleRecords,
      "2026-12-19T13:00:00.000Z"
    );
    const parsed = JSON.parse(jsonStr);
    expect(parsed.schema).toBe("clearapprove.compliance.v1");
    expect(parsed.summary.trackedPages).toBe(1);
    expect(parsed.summary.auditEntries).toBe(1);
  });
});
