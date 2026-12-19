import type {
  Actor,
  ApprovalDecision,
  ApprovalState,
  AuditAction,
  AuditLogEntry,
  ComplianceSummary,
  PageApprovalRecord,
  SpaceAssignment,
  WorkflowTemplate,
} from "./types";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function addDaysIso(isoTimestamp: string, days: number): string {
  const date = new Date(isoTimestamp);
  return new Date(date.getTime() + days * MS_PER_DAY).toISOString();
}

export function createAuditId(prefix: string, timestamp: string, pageId: string): string {
  const compact = timestamp.replace(/[^0-9]/g, "").slice(0, 17);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${pageId}-${compact}-${rand}`;
}

export function createDefaultTemplates(nowIso: string): WorkflowTemplate[] {
  return [
    {
      id: "tpl-iso27001-policy",
      name: "ISO 27001 / SOC 2 Policy Approval",
      description:
        "Two-stage compliance sign-off (Peer Review + Compliance Sign-Off) with annual expiry and read confirmations.",
      stages: [
        {
          id: "stage-peer",
          name: "Peer Review",
          approverAccountIds: [],
          minApprovals: 1,
        },
        {
          id: "stage-compliance",
          name: "Compliance Sign-Off",
          approverAccountIds: [],
          minApprovals: 1,
        },
      ],
      autoResetOnEdit: true,
      reviewIntervalDays: 365,
      requireReadConfirmation: true,
      updatedAt: nowIso,
      updatedBy: "system",
    },
    {
      id: "tpl-sop-standard",
      name: "Standard Operating Procedure (SOP)",
      description:
        "Single-stage operational approval with 180-day review cycle and automatic reset on page edit.",
      stages: [
        {
          id: "stage-owner",
          name: "Owner Approval",
          approverAccountIds: [],
          minApprovals: 1,
        },
      ],
      autoResetOnEdit: true,
      reviewIntervalDays: 180,
      requireReadConfirmation: true,
      updatedAt: nowIso,
      updatedBy: "system",
    },
    {
      id: "tpl-quick-signoff",
      name: "Lightweight Team Sign-Off",
      description:
        "Fast single-stage sign-off without expiry for runbooks, RFCs, and internal specs.",
      stages: [
        {
          id: "stage-team",
          name: "Team Approval",
          approverAccountIds: [],
          minApprovals: 1,
        },
      ],
      autoResetOnEdit: false,
      reviewIntervalDays: null,
      requireReadConfirmation: false,
      updatedAt: nowIso,
      updatedBy: "system",
    },
  ];
}

export function validateWorkflowTemplate(
  template: Pick<WorkflowTemplate, "name" | "stages" | "reviewIntervalDays">
): string[] {
  const errors: string[] = [];
  if (!template.name || template.name.trim().length < 2) {
    errors.push("Workflow name must be at least 2 characters.");
  }
  if (!Array.isArray(template.stages) || template.stages.length === 0) {
    errors.push("Workflow must have at least one approval stage.");
  } else {
    template.stages.forEach((stage, idx) => {
      if (!stage.name || stage.name.trim().length === 0) {
        errors.push(`Stage ${idx + 1} must have a name.`);
      }
      if (!Number.isInteger(stage.minApprovals) || stage.minApprovals < 1) {
        errors.push(`Stage "${stage.name || idx + 1}" requires at least 1 approval.`);
      }
      if (
        stage.approverAccountIds.length > 0 &&
        stage.minApprovals > stage.approverAccountIds.length
      ) {
        errors.push(
          `Stage "${stage.name || idx + 1}" minApprovals (${stage.minApprovals}) exceeds assigned approvers (${stage.approverAccountIds.length}).`
        );
      }
    });
  }
  if (
    template.reviewIntervalDays !== null &&
    (!Number.isInteger(template.reviewIntervalDays) ||
      template.reviewIntervalDays < 1 ||
      template.reviewIntervalDays > 3650)
  ) {
    errors.push("Review interval must be null or an integer between 1 and 3650 days.");
  }
  return errors;
}

export function resolveSpaceWorkflow(
  spaceKey: string,
  assignments: Record<string, SpaceAssignment>,
  globalDefaultWorkflowId: string | null,
  templates: WorkflowTemplate[]
): WorkflowTemplate | null {
  const assignment = assignments[spaceKey];
  let workflowId: string | null = globalDefaultWorkflowId;

  if (assignment) {
    if (!assignment.inheritGlobalDefault) {
      workflowId = assignment.workflowId;
    } else if (assignment.workflowId) {
      workflowId = assignment.workflowId;
    }
  }

  if (!workflowId) return null;
  return templates.find((t) => t.id === workflowId) ?? null;
}

export function createInitialPageRecord(params: {
  pageId: string;
  pageTitle: string;
  spaceKey: string;
  workflowId: string;
  currentVersion: number;
  nowIso: string;
}): PageApprovalRecord {
  return {
    pageId: params.pageId,
    pageTitle: params.pageTitle,
    spaceKey: params.spaceKey,
    workflowId: params.workflowId,
    state: "DRAFT",
    currentStageIndex: 0,
    currentVersion: params.currentVersion,
    approvedVersion: null,
    approvedAt: null,
    expiresAt: null,
    decisions: [],
    readConfirmations: [],
    updatedAt: params.nowIso,
  };
}

export function submitForReview(
  record: PageApprovalRecord,
  template: WorkflowTemplate,
  actor: Actor,
  comment: string,
  nowIso: string
): { record: PageApprovalRecord; auditEntry: AuditLogEntry } {
  if (record.state === "IN_REVIEW") {
    throw new Error("Page is already in review.");
  }
  if (template.stages.length === 0) {
    throw new Error("Workflow template has no stages.");
  }

  const fromState: ApprovalState = record.state;
  const updated: PageApprovalRecord = {
    ...record,
    workflowId: template.id,
    state: "IN_REVIEW",
    currentStageIndex: 0,
    decisions: [],
    updatedAt: nowIso,
  };

  const auditEntry: AuditLogEntry = {
    id: createAuditId("aud", nowIso, record.pageId),
    timestamp: nowIso,
    pageId: record.pageId,
    pageTitle: record.pageTitle,
    spaceKey: record.spaceKey,
    pageVersion: record.currentVersion,
    actorAccountId: actor.accountId,
    actorDisplayName: actor.displayName,
    action: "SUBMITTED_FOR_REVIEW",
    fromState,
    toState: "IN_REVIEW",
    comment: comment.trim() || `Submitted for review using "${template.name}"`,
  };

  return { record: updated, auditEntry };
}

export function recordDecision(
  record: PageApprovalRecord,
  template: WorkflowTemplate,
  actor: Actor,
  decision: "APPROVED" | "REJECTED",
  comment: string,
  nowIso: string
): { record: PageApprovalRecord; auditEntry: AuditLogEntry } {
  if (record.state !== "IN_REVIEW") {
    throw new Error(`Cannot record decision when page state is ${record.state}.`);
  }

  const stage = template.stages[record.currentStageIndex];
  if (!stage) {
    throw new Error("Invalid workflow stage index.");
  }

  if (
    stage.approverAccountIds.length > 0 &&
    !stage.approverAccountIds.includes(actor.accountId)
  ) {
    throw new Error(`User ${actor.displayName} is not an assigned approver for stage "${stage.name}".`);
  }

  const newDecision: ApprovalDecision = {
    accountId: actor.accountId,
    displayName: actor.displayName,
    decision,
    stageId: stage.id,
    comment: comment.trim(),
    pageVersion: record.currentVersion,
    timestamp: nowIso,
  };

  // Replace any prior vote by the same user on the same stage + version
  const filteredDecisions = record.decisions.filter(
    (d) =>
      !(
        d.accountId === actor.accountId &&
        d.stageId === stage.id &&
        d.pageVersion === record.currentVersion
      )
  );
  const decisions = [...filteredDecisions, newDecision];

  if (decision === "REJECTED") {
    const updated: PageApprovalRecord = {
      ...record,
      state: "REJECTED",
      decisions,
      updatedAt: nowIso,
    };
    const auditEntry: AuditLogEntry = {
      id: createAuditId("aud", nowIso, record.pageId),
      timestamp: nowIso,
      pageId: record.pageId,
      pageTitle: record.pageTitle,
      spaceKey: record.spaceKey,
      pageVersion: record.currentVersion,
      actorAccountId: actor.accountId,
      actorDisplayName: actor.displayName,
      action: "REJECTED",
      fromState: "IN_REVIEW",
      toState: "REJECTED",
      comment: comment.trim() || `Rejected at stage "${stage.name}"`,
    };
    return { record: updated, auditEntry };
  }

  // Count distinct approvals for this stage & version
  const stageApprovals = decisions.filter(
    (d) =>
      d.stageId === stage.id &&
      d.pageVersion === record.currentVersion &&
      d.decision === "APPROVED"
  );

  const stageComplete = stageApprovals.length >= stage.minApprovals;
  const isLastStage = record.currentStageIndex >= template.stages.length - 1;

  let nextState: ApprovalState = "IN_REVIEW";
  let nextStageIndex = record.currentStageIndex;
  let approvedVersion = record.approvedVersion;
  let approvedAt = record.approvedAt;
  let expiresAt = record.expiresAt;
  let action: AuditAction = "STAGE_APPROVED";

  if (stageComplete && isLastStage) {
    nextState = "APPROVED";
    approvedVersion = record.currentVersion;
    approvedAt = nowIso;
    expiresAt =
      template.reviewIntervalDays !== null
        ? addDaysIso(nowIso, template.reviewIntervalDays)
        : null;
    action = "APPROVED";
  } else if (stageComplete && !isLastStage) {
    nextStageIndex = record.currentStageIndex + 1;
    action = "STAGE_APPROVED";
  }

  const updated: PageApprovalRecord = {
    ...record,
    state: nextState,
    currentStageIndex: nextStageIndex,
    approvedVersion,
    approvedAt,
    expiresAt,
    decisions,
    updatedAt: nowIso,
  };

  const auditEntry: AuditLogEntry = {
    id: createAuditId("aud", nowIso, record.pageId),
    timestamp: nowIso,
    pageId: record.pageId,
    pageTitle: record.pageTitle,
    spaceKey: record.spaceKey,
    pageVersion: record.currentVersion,
    actorAccountId: actor.accountId,
    actorDisplayName: actor.displayName,
    action,
    fromState: "IN_REVIEW",
    toState: nextState,
    comment:
      comment.trim() ||
      (action === "APPROVED"
        ? `Approved at final stage "${stage.name}"`
        : `Approved stage "${stage.name}"`),
  };

  return { record: updated, auditEntry };
}

export function recordReadConfirmation(
  record: PageApprovalRecord,
  actor: Actor,
  nowIso: string
): { record: PageApprovalRecord; auditEntry: AuditLogEntry; alreadyConfirmed: boolean } {
  const existing = record.readConfirmations.find(
    (rc) => rc.accountId === actor.accountId && rc.pageVersion === record.currentVersion
  );
  if (existing) {
    return {
      record,
      alreadyConfirmed: true,
      auditEntry: {
        id: createAuditId("aud", nowIso, record.pageId),
        timestamp: nowIso,
        pageId: record.pageId,
        pageTitle: record.pageTitle,
        spaceKey: record.spaceKey,
        pageVersion: record.currentVersion,
        actorAccountId: actor.accountId,
        actorDisplayName: actor.displayName,
        action: "READ_CONFIRMED",
        fromState: record.state,
        toState: record.state,
        comment: `Read confirmation already recorded for v${record.currentVersion}`,
      },
    };
  }

  const updated: PageApprovalRecord = {
    ...record,
    readConfirmations: [
      ...record.readConfirmations,
      {
        accountId: actor.accountId,
        displayName: actor.displayName,
        pageVersion: record.currentVersion,
        confirmedAt: nowIso,
      },
    ],
    updatedAt: nowIso,
  };

  const auditEntry: AuditLogEntry = {
    id: createAuditId("aud", nowIso, record.pageId),
    timestamp: nowIso,
    pageId: record.pageId,
    pageTitle: record.pageTitle,
    spaceKey: record.spaceKey,
    pageVersion: record.currentVersion,
    actorAccountId: actor.accountId,
    actorDisplayName: actor.displayName,
    action: "READ_CONFIRMED",
    fromState: record.state,
    toState: record.state,
    comment: `Confirmed reading v${record.currentVersion}`,
  };

  return { record: updated, auditEntry, alreadyConfirmed: false };
}

export function handlePageUpdated(
  record: PageApprovalRecord,
  template: WorkflowTemplate | null,
  newVersion: number,
  newTitle: string,
  actor: Actor,
  nowIso: string
): { record: PageApprovalRecord; auditEntry: AuditLogEntry | null } {
  const versionIncreased = newVersion > record.currentVersion;
  const shouldReset =
    Boolean(template?.autoResetOnEdit) &&
    versionIncreased &&
    (record.state === "APPROVED" || record.state === "IN_REVIEW");

  if (!shouldReset) {
    return {
      record: {
        ...record,
        pageTitle: newTitle || record.pageTitle,
        currentVersion: Math.max(record.currentVersion, newVersion),
        updatedAt: nowIso,
      },
      auditEntry: null,
    };
  }

  const fromState = record.state;
  const updated: PageApprovalRecord = {
    ...record,
    pageTitle: newTitle || record.pageTitle,
    currentVersion: newVersion,
    state: "OUTDATED",
    currentStageIndex: 0,
    updatedAt: nowIso,
  };

  const auditEntry: AuditLogEntry = {
    id: createAuditId("aud", nowIso, record.pageId),
    timestamp: nowIso,
    pageId: record.pageId,
    pageTitle: updated.pageTitle,
    spaceKey: record.spaceKey,
    pageVersion: newVersion,
    actorAccountId: actor.accountId,
    actorDisplayName: actor.displayName,
    action: "AUTO_RESET_ON_EDIT",
    fromState,
    toState: "OUTDATED",
    comment: `Page updated to v${newVersion}; approval reset required.`,
  };

  return { record: updated, auditEntry };
}

export function evaluateExpiry(
  record: PageApprovalRecord,
  nowIso: string
): { record: PageApprovalRecord; expired: boolean; auditEntry: AuditLogEntry | null } {
  if (record.state !== "APPROVED" || !record.expiresAt) {
    return { record, expired: false, auditEntry: null };
  }

  const nowMs = new Date(nowIso).getTime();
  const expiresMs = new Date(record.expiresAt).getTime();
  if (nowMs < expiresMs) {
    return { record, expired: false, auditEntry: null };
  }

  const updated: PageApprovalRecord = {
    ...record,
    state: "OUTDATED",
    updatedAt: nowIso,
  };

  const auditEntry: AuditLogEntry = {
    id: createAuditId("aud", nowIso, record.pageId),
    timestamp: nowIso,
    pageId: record.pageId,
    pageTitle: record.pageTitle,
    spaceKey: record.spaceKey,
    pageVersion: record.currentVersion,
    actorAccountId: "system",
    actorDisplayName: "ClearApprove Scheduler",
    action: "AUTO_EXPIRED",
    fromState: "APPROVED",
    toState: "OUTDATED",
    comment: `Approval expired on ${record.expiresAt.slice(0, 10)}; re-approval required.`,
  };

  return { record: updated, expired: true, auditEntry };
}

export function computeComplianceSummary(
  records: PageApprovalRecord[],
  nowIso: string,
  expiringSoonDays = 30
): ComplianceSummary {
  const nowMs = new Date(nowIso).getTime();
  const soonMs = nowMs + expiringSoonDays * MS_PER_DAY;

  const summary: ComplianceSummary = {
    totalTracked: records.length,
    approved: 0,
    inReview: 0,
    rejected: 0,
    outdated: 0,
    draft: 0,
    expiringSoon: 0,
    totalReadConfirmations: 0,
  };

  for (const r of records) {
    summary.totalReadConfirmations += r.readConfirmations.length;
    switch (r.state) {
      case "APPROVED":
        summary.approved++;
        if (r.expiresAt) {
          const expMs = new Date(r.expiresAt).getTime();
          if (expMs >= nowMs && expMs <= soonMs) {
            summary.expiringSoon++;
          }
        }
        break;
      case "IN_REVIEW":
        summary.inReview++;
        break;
      case "REJECTED":
        summary.rejected++;
        break;
      case "OUTDATED":
        summary.outdated++;
        break;
      case "DRAFT":
        summary.draft++;
        break;
    }
  }

  return summary;
}
