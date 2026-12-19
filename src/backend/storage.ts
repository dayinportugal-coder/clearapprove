import { kvs } from "@forge/kvs";
import type {
  AuditLogEntry,
  GlobalConfig,
  PageApprovalRecord,
  SpaceAssignment,
} from "../core/types";
import { createDefaultTemplates } from "../core/workflowEngine";

const KEY_GLOBAL_CONFIG = "clearapprove:global-config";
const KEY_SPACE_ASSIGNMENTS = "clearapprove:space-assignments";
const KEY_TRACKED_PAGE_IDS = "clearapprove:tracked-page-ids";
const KEY_AUDIT_LOG = "clearapprove:audit-log";
const pageKey = (pageId: string) => `clearapprove:page:${pageId}`;

const MAX_AUDIT_ENTRIES = 2000;

export async function getGlobalConfig(): Promise<GlobalConfig> {
  const stored = await kvs.get<GlobalConfig>(KEY_GLOBAL_CONFIG);
  if (stored && Array.isArray(stored.templates) && stored.templates.length > 0) {
    return stored;
  }
  const nowIso = new Date().toISOString();
  const templates = createDefaultTemplates(nowIso);
  const initial: GlobalConfig = {
    defaultWorkflowId: templates[0].id,
    templates,
  };
  await kvs.set(KEY_GLOBAL_CONFIG, initial);
  return initial;
}

export async function saveGlobalConfig(config: GlobalConfig): Promise<void> {
  await kvs.set(KEY_GLOBAL_CONFIG, config);
}

export async function getSpaceAssignments(): Promise<Record<string, SpaceAssignment>> {
  const stored = await kvs.get<Record<string, SpaceAssignment>>(KEY_SPACE_ASSIGNMENTS);
  return stored ?? {};
}

export async function saveSpaceAssignments(
  assignments: Record<string, SpaceAssignment>
): Promise<void> {
  await kvs.set(KEY_SPACE_ASSIGNMENTS, assignments);
}

export async function getTrackedPageIds(): Promise<string[]> {
  const ids = await kvs.get<string[]>(KEY_TRACKED_PAGE_IDS);
  return Array.isArray(ids) ? ids : [];
}

export async function getPageRecord(pageId: string): Promise<PageApprovalRecord | null> {
  const rec = await kvs.get<PageApprovalRecord>(pageKey(pageId));
  return rec ?? null;
}

export async function savePageRecord(record: PageApprovalRecord): Promise<void> {
  await kvs.set(pageKey(record.pageId), record);
  const ids = await getTrackedPageIds();
  if (!ids.includes(record.pageId)) {
    await kvs.set(KEY_TRACKED_PAGE_IDS, [...ids, record.pageId]);
  }
}

export async function getAllPageRecords(): Promise<PageApprovalRecord[]> {
  const ids = await getTrackedPageIds();
  if (ids.length === 0) return [];
  const results = await Promise.all(ids.map((id) => getPageRecord(id)));
  return results.filter((r): r is PageApprovalRecord => r !== null);
}

export async function getAuditLog(): Promise<AuditLogEntry[]> {
  const entries = await kvs.get<AuditLogEntry[]>(KEY_AUDIT_LOG);
  return Array.isArray(entries) ? entries : [];
}

export async function appendAuditEntry(entry: AuditLogEntry): Promise<void> {
  const current = await getAuditLog();
  const next = [entry, ...current].slice(0, MAX_AUDIT_ENTRIES);
  await kvs.set(KEY_AUDIT_LOG, next);
}
