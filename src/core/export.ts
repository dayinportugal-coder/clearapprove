import type { AuditLogEntry, PageApprovalRecord } from "./types";

function escapeCsvField(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Protect spreadsheets from formula injection
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportAuditLogToCsv(entries: AuditLogEntry[]): string {
  const headers = [
    "Audit ID",
    "Timestamp (UTC)",
    "Space Key",
    "Page ID",
    "Page Title",
    "Page Version",
    "Actor Account ID",
    "Actor Name",
    "Action",
    "From State",
    "To State",
    "Comment",
  ];

  const rows = entries.map((e) =>
    [
      e.id,
      e.timestamp,
      e.spaceKey,
      e.pageId,
      e.pageTitle,
      e.pageVersion,
      e.actorAccountId,
      e.actorDisplayName,
      e.action,
      e.fromState ?? "",
      e.toState,
      e.comment,
    ]
      .map(escapeCsvField)
      .join(",")
  );

  return [headers.join(","), ...rows].join("\n");
}

export function exportComplianceReportToCsv(records: PageApprovalRecord[]): string {
  const headers = [
    "Space Key",
    "Page ID",
    "Page Title",
    "Workflow ID",
    "State",
    "Current Version",
    "Approved Version",
    "Approved At (UTC)",
    "Expires At (UTC)",
    "Read Confirmations (Current Version)",
    "Total Read Confirmations",
    "Last Updated (UTC)",
  ];

  const rows = records.map((r) => {
    const currentVersionReads = r.readConfirmations.filter(
      (rc) => rc.pageVersion === r.currentVersion
    ).length;
    return [
      r.spaceKey,
      r.pageId,
      r.pageTitle,
      r.workflowId,
      r.state,
      r.currentVersion,
      r.approvedVersion ?? "",
      r.approvedAt ?? "",
      r.expiresAt ?? "",
      currentVersionReads,
      r.readConfirmations.length,
      r.updatedAt,
    ]
      .map(escapeCsvField)
      .join(",");
  });

  return [headers.join(","), ...rows].join("\n");
}

export function exportComplianceBundleToJson(
  entries: AuditLogEntry[],
  records: PageApprovalRecord[],
  generatedAtIso: string
): string {
  return JSON.stringify(
    {
      schema: "clearapprove.compliance.v1",
      generatedAt: generatedAtIso,
      summary: {
        trackedPages: records.length,
        auditEntries: entries.length,
      },
      pages: records,
      auditLog: entries,
    },
    null,
    2
  );
}
