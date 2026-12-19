import {
  evaluateExpiry,
  handlePageUpdated,
  resolveSpaceWorkflow,
} from "../core/workflowEngine";
import {
  appendAuditEntry,
  getAllPageRecords,
  getGlobalConfig,
  getPageRecord,
  getSpaceAssignments,
  savePageRecord,
} from "./storage";

interface ConfluencePageUpdatedEvent {
  content?: {
    id?: string;
    title?: string;
    version?: { number?: number };
    space?: { key?: string };
  };
  atlassianId?: string;
}

export async function onPageUpdated(event: ConfluencePageUpdatedEvent): Promise<void> {
  const pageId = event?.content?.id ? String(event.content.id) : null;
  if (!pageId) return;

  const existing = await getPageRecord(pageId);
  if (!existing) return;

  const [config, assignments] = await Promise.all([
    getGlobalConfig(),
    getSpaceAssignments(),
  ]);

  const spaceKey = event.content?.space?.key ?? existing.spaceKey;
  const template = resolveSpaceWorkflow(
    spaceKey,
    assignments,
    config.defaultWorkflowId,
    config.templates
  );

  const newVersion = Number(event.content?.version?.number ?? existing.currentVersion + 1);
  const newTitle = event.content?.title ?? existing.pageTitle;
  const nowIso = new Date().toISOString();

  const { record, auditEntry } = handlePageUpdated(
    existing,
    template,
    newVersion,
    newTitle,
    {
      accountId: event.atlassianId ?? "confluence-editor",
      displayName: "Page Editor",
    },
    nowIso
  );

  await savePageRecord(record);
  if (auditEntry) {
    await appendAuditEntry(auditEntry);
  }
}

export async function onDailyExpiryCheck(): Promise<{ checked: number; expired: number }> {
  const nowIso = new Date().toISOString();
  const records = await getAllPageRecords();
  let expiredCount = 0;

  for (const rec of records) {
    const res = evaluateExpiry(rec, nowIso);
    if (res.expired && res.auditEntry) {
      await savePageRecord(res.record);
      await appendAuditEntry(res.auditEntry);
      expiredCount++;
    }
  }

  return { checked: records.length, expired: expiredCount };
}
