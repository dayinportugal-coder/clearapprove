import Resolver from "@forge/resolver";
import {
  computeComplianceSummary,
  createInitialPageRecord,
  evaluateExpiry,
  recordDecision,
  recordReadConfirmation,
  resolveSpaceWorkflow,
  submitForReview,
  validateWorkflowTemplate,
} from "../core/workflowEngine";
import {
  exportAuditLogToCsv,
  exportComplianceBundleToJson,
  exportComplianceReportToCsv,
} from "../core/export";
import type { SpaceAssignment, WorkflowTemplate } from "../core/types";
import {
  appendAuditEntry,
  getAllPageRecords,
  getAuditLog,
  getGlobalConfig,
  getPageRecord,
  getSpaceAssignments,
  saveGlobalConfig,
  savePageRecord,
  saveSpaceAssignments,
} from "./storage";
import {
  canViewStoredEntry,
  getCurrentUser,
  getPageMetadata,
  getVisiblePages,
  getVisibleSpacesByKey,
  listConfluenceSpaces,
} from "./confluenceClient";
import type { AuditLogEntry, PageApprovalRecord } from "../core/types";

const resolver = new Resolver();

function filterAssignments(
  assignments: Record<string, SpaceAssignment>,
  visibleSpaces: Set<string>
): Record<string, SpaceAssignment> {
  return Object.fromEntries(
    Object.entries(assignments).filter(([key]) => visibleSpaces.has(key))
  );
}

async function filterVisibleData(
  records: PageApprovalRecord[],
  auditLog: AuditLogEntry[],
  extraSpaceKeys: string[] = []
) {
  const entries = [...records, ...auditLog];
  const visibility = await getVisiblePages(
    entries.map((entry) => entry.pageId),
    [...extraSpaceKeys, ...entries.map((entry) => entry.spaceKey)]
  );
  return {
    records: records.filter((record) => canViewStoredEntry(visibility, record)),
    auditLog: auditLog.filter((entry) => canViewStoredEntry(visibility, entry)),
    visibleSpaces: visibility.spaceKeys,
  };
}

resolver.define("getGlobalDashboard", async () => {
  const nowIso = new Date().toISOString();
  const [config, assignments, spaces, records, auditLog] = await Promise.all([
    getGlobalConfig(),
    getSpaceAssignments(),
    listConfluenceSpaces(),
    getAllPageRecords(),
    getAuditLog(),
  ]);

  const visible = await filterVisibleData(records, auditLog, Object.keys(assignments));
  const summary = computeComplianceSummary(visible.records, nowIso, 30);

  return {
    config,
    assignments: filterAssignments(assignments, visible.visibleSpaces),
    spaces,
    records: visible.records,
    summary,
    auditLog: visible.auditLog.slice(0, 100),
  };
});

resolver.define("saveWorkflowTemplate", async ({ payload }) => {
  const input = payload as {
    template: Omit<WorkflowTemplate, "updatedAt" | "updatedBy">;
    setAsGlobalDefault?: boolean;
  };
  const errors = validateWorkflowTemplate(input.template);
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const [config, actor] = await Promise.all([getGlobalConfig(), getCurrentUser()]);
  const nowIso = new Date().toISOString();
  const id =
    input.template.id?.trim() ||
    `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const saved: WorkflowTemplate = {
    ...input.template,
    id,
    name: input.template.name.trim(),
    description: (input.template.description ?? "").trim(),
    updatedAt: nowIso,
    updatedBy: actor.displayName,
  };

  const exists = config.templates.some((t) => t.id === id);
  const templates = exists
    ? config.templates.map((t) => (t.id === id ? saved : t))
    : [...config.templates, saved];

  const defaultWorkflowId = input.setAsGlobalDefault
    ? id
    : config.defaultWorkflowId ?? id;

  const nextConfig = { defaultWorkflowId, templates };
  await saveGlobalConfig(nextConfig);
  return { ok: true, config: nextConfig, saved };
});

resolver.define("deleteWorkflowTemplate", async ({ payload }) => {
  const { templateId } = payload as { templateId: string };
  const config = await getGlobalConfig();
  if (config.templates.length <= 1) {
    return { ok: false, errors: ["At least one workflow template must remain."] };
  }
  const templates = config.templates.filter((t) => t.id !== templateId);
  const defaultWorkflowId =
    config.defaultWorkflowId === templateId
      ? templates[0]?.id ?? null
      : config.defaultWorkflowId;

  const nextConfig = { defaultWorkflowId, templates };
  await saveGlobalConfig(nextConfig);
  return { ok: true, config: nextConfig };
});

resolver.define("assignWorkflowToSpaces", async ({ payload }) => {
  const { workflowId, applyToAllSpaces, spaceKeys } = payload as {
    workflowId: string;
    applyToAllSpaces: boolean;
    spaceKeys?: string[];
  };

  const [config, existing, spaces] = await Promise.all([
    getGlobalConfig(),
    getSpaceAssignments(),
    listConfluenceSpaces(),
  ]);

  const template = config.templates.find((t) => t.id === workflowId);
  if (!template) {
    return { ok: false, error: "Selected workflow template not found." };
  }

  const nowIso = new Date().toISOString();
  const nextAssignments: Record<string, SpaceAssignment> = { ...existing };

  if (applyToAllSpaces) {
    // Set as global default AND assign explicitly to all current spaces
    await saveGlobalConfig({ ...config, defaultWorkflowId: workflowId });
    for (const sp of spaces) {
      nextAssignments[sp.key] = {
        spaceKey: sp.key,
        spaceName: sp.name,
        workflowId,
        inheritGlobalDefault: true,
        updatedAt: nowIso,
      };
    }
  } else {
    const selected = new Set(spaceKeys ?? []);
    for (const sp of spaces) {
      if (selected.has(sp.key)) {
        nextAssignments[sp.key] = {
          spaceKey: sp.key,
          spaceName: sp.name,
          workflowId,
          inheritGlobalDefault: false,
          updatedAt: nowIso,
        };
      }
    }
  }

  await saveSpaceAssignments(nextAssignments);
  const visibleSpaces = await getVisibleSpacesByKey(Object.keys(nextAssignments));
  return {
    ok: true,
    assignedCount: applyToAllSpaces ? spaces.length : (spaceKeys?.length ?? 0),
    assignments: filterAssignments(nextAssignments, visibleSpaces),
  };
});

resolver.define("getSpaceConfig", async ({ payload }) => {
  const { spaceKey } = payload as { spaceKey: string };
  const visibleSpaces = await getVisibleSpacesByKey([spaceKey]);
  if (!visibleSpaces.has(spaceKey)) {
    throw new Error("This space is unavailable or you do not have permission to view it.");
  }
  const [config, assignments, records] = await Promise.all([
    getGlobalConfig(),
    getSpaceAssignments(),
    getAllPageRecords(),
  ]);

  const activeTemplate = resolveSpaceWorkflow(
    spaceKey,
    assignments,
    config.defaultWorkflowId,
    config.templates
  );
  const visible = await filterVisibleData(
    records.filter((r) => r.spaceKey === spaceKey),
    []
  );

  return {
    spaceKey,
    assignment: Object.prototype.hasOwnProperty.call(assignments, spaceKey)
      ? assignments[spaceKey]
      : null,
    activeTemplate,
    templates: config.templates,
    globalDefaultWorkflowId: config.defaultWorkflowId,
    records: visible.records,
  };
});

resolver.define("saveSpaceOverride", async ({ payload }) => {
  const { spaceKey, spaceName, workflowId, inheritGlobalDefault } = payload as {
    spaceKey: string;
    spaceName?: string;
    workflowId: string | null;
    inheritGlobalDefault: boolean;
  };

  const visibleSpaces = await getVisibleSpacesByKey([spaceKey]);
  if (!visibleSpaces.has(spaceKey)) {
    throw new Error("This space is unavailable or you do not have permission to view it.");
  }
  const assignments = await getSpaceAssignments();
  assignments[spaceKey] = {
    spaceKey,
    spaceName: spaceName || spaceKey,
    workflowId: inheritGlobalDefault ? null : workflowId,
    inheritGlobalDefault,
    updatedAt: new Date().toISOString(),
  };
  await saveSpaceAssignments(assignments);
  return { ok: true, assignment: assignments[spaceKey] };
});

async function loadOrInitializePageContext(pageId: string) {
  const nowIso = new Date().toISOString();
  const meta = await getPageMetadata(pageId);
  if (!meta) {
    throw new Error("This page is unavailable or you do not have permission to view it.");
  }
  const [config, assignments, existingRecord, actor, auditLog] = await Promise.all([
    getGlobalConfig(),
    getSpaceAssignments(),
    getPageRecord(pageId),
    getCurrentUser(),
    getAuditLog(),
  ]);

  const spaceKey = meta.spaceKey;
  const pageTitle = meta.title;
  const currentVersion = meta.version;
  const historicalSpaces = [
    ...(existingRecord ? [existingRecord.spaceKey] : []),
    ...auditLog.filter((e) => e.pageId === pageId).map((e) => e.spaceKey),
  ].filter((key) => key !== spaceKey);
  const visibleHistoricalSpaces = await getVisibleSpacesByKey(historicalSpaces);
  const canViewHistory = (key: string) =>
    key === spaceKey || visibleHistoricalSpaces.has(key);
  if (existingRecord && !canViewHistory(existingRecord.spaceKey)) {
    throw new Error("This page is unavailable or you do not have permission to view it.");
  }

  const template = resolveSpaceWorkflow(
    spaceKey,
    assignments,
    config.defaultWorkflowId,
    config.templates
  );

  let record =
    existingRecord ??
    createInitialPageRecord({
      pageId,
      pageTitle,
      spaceKey,
      workflowId: template?.id ?? config.templates[0]?.id ?? "tpl-default",
      currentVersion,
      nowIso,
    });

  // Keep title/version synced and check expiry lazily on view as well
  if (
    record.pageTitle !== pageTitle ||
    record.currentVersion < currentVersion ||
    record.spaceKey !== spaceKey
  ) {
    record = {
      ...record,
      spaceKey,
      pageTitle,
      currentVersion: Math.max(record.currentVersion, currentVersion),
    };
  }
  const expiryCheck = evaluateExpiry(record, nowIso);
  if (expiryCheck.expired && expiryCheck.auditEntry) {
    record = expiryCheck.record;
    await savePageRecord(record);
    await appendAuditEntry(expiryCheck.auditEntry);
  }

  const pageAudit = auditLog
    .filter((e) => e.pageId === pageId && canViewHistory(e.spaceKey))
    .slice(0, 50);

  return { record, template, actor, pageAudit, nowIso };
}

resolver.define("getPageApproval", async ({ payload }) => {
  const { pageId } = payload as { pageId: string };
  const ctx = await loadOrInitializePageContext(pageId);
  const currentUserConfirmedRead = ctx.record.readConfirmations.some(
    (rc) =>
      rc.accountId === ctx.actor.accountId &&
      rc.pageVersion === ctx.record.currentVersion
  );

  return {
    record: ctx.record,
    template: ctx.template,
    actor: ctx.actor,
    currentUserConfirmedRead,
    auditLog: ctx.pageAudit,
  };
});

resolver.define("submitPageForReview", async ({ payload }) => {
  const { pageId, comment } = payload as { pageId: string; comment?: string };
  const ctx = await loadOrInitializePageContext(pageId);
  if (!ctx.template) {
    return { ok: false, error: "No workflow template is configured for this space." };
  }
  const result = submitForReview(
    ctx.record,
    ctx.template,
    ctx.actor,
    comment ?? "",
    ctx.nowIso
  );
  await savePageRecord(result.record);
  await appendAuditEntry(result.auditEntry);
  return { ok: true, record: result.record, auditEntry: result.auditEntry };
});

resolver.define("approvePage", async ({ payload }) => {
  const { pageId, comment } = payload as { pageId: string; comment?: string };
  const ctx = await loadOrInitializePageContext(pageId);
  if (!ctx.template) {
    return { ok: false, error: "No workflow template is configured for this space." };
  }
  const result = recordDecision(
    ctx.record,
    ctx.template,
    ctx.actor,
    "APPROVED",
    comment ?? "",
    ctx.nowIso
  );
  await savePageRecord(result.record);
  await appendAuditEntry(result.auditEntry);
  return { ok: true, record: result.record, auditEntry: result.auditEntry };
});

resolver.define("rejectPage", async ({ payload }) => {
  const { pageId, comment } = payload as { pageId: string; comment?: string };
  const ctx = await loadOrInitializePageContext(pageId);
  if (!ctx.template) {
    return { ok: false, error: "No workflow template is configured for this space." };
  }
  const result = recordDecision(
    ctx.record,
    ctx.template,
    ctx.actor,
    "REJECTED",
    comment ?? "",
    ctx.nowIso
  );
  await savePageRecord(result.record);
  await appendAuditEntry(result.auditEntry);
  return { ok: true, record: result.record, auditEntry: result.auditEntry };
});

resolver.define("confirmPageRead", async ({ payload }) => {
  const { pageId } = payload as { pageId: string };
  const ctx = await loadOrInitializePageContext(pageId);
  const result = recordReadConfirmation(ctx.record, ctx.actor, ctx.nowIso);
  if (!result.alreadyConfirmed) {
    await savePageRecord(result.record);
    await appendAuditEntry(result.auditEntry);
  }
  return {
    ok: true,
    alreadyConfirmed: result.alreadyConfirmed,
    record: result.record,
  };
});

resolver.define("exportComplianceData", async ({ payload }) => {
  const { format } = payload as {
    format: "audit-csv" | "compliance-csv" | "json";
  };
  const nowIso = new Date().toISOString();
  const [allRecords, allAuditLog] = await Promise.all([getAllPageRecords(), getAuditLog()]);
  const { records, auditLog } = await filterVisibleData(allRecords, allAuditLog);

  if (format === "audit-csv") {
    return {
      format,
      filename: `clearapprove-audit-log-${nowIso.slice(0, 10)}.csv`,
      content: exportAuditLogToCsv(auditLog),
    };
  }
  if (format === "compliance-csv") {
    return {
      format,
      filename: `clearapprove-compliance-report-${nowIso.slice(0, 10)}.csv`,
      content: exportComplianceReportToCsv(records),
    };
  }
  return {
    format: "json",
    filename: `clearapprove-compliance-bundle-${nowIso.slice(0, 10)}.json`,
    content: exportComplianceBundleToJson(auditLog, records, nowIso),
  };
});

export const handler = resolver.getDefinitions();
