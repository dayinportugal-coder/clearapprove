export type ApprovalState =
  | "DRAFT"
  | "IN_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "OUTDATED";

export type AuditAction =
  | "SUBMITTED_FOR_REVIEW"
  | "STAGE_APPROVED"
  | "APPROVED"
  | "REJECTED"
  | "READ_CONFIRMED"
  | "AUTO_RESET_ON_EDIT"
  | "AUTO_EXPIRED";

export interface Actor {
  accountId: string;
  displayName: string;
}

export interface WorkflowStage {
  id: string;
  name: string;
  /** Empty array means any Confluence user with access can approve this stage. */
  approverAccountIds: string[];
  minApprovals: number;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  stages: WorkflowStage[];
  autoResetOnEdit: boolean;
  /** Number of days until an approved page automatically becomes OUTDATED. Null means no expiry. */
  reviewIntervalDays: number | null;
  requireReadConfirmation: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface SpaceAssignment {
  spaceKey: string;
  spaceName: string;
  /** Explicit workflow template ID, or null if inheriting global default. */
  workflowId: string | null;
  inheritGlobalDefault: boolean;
  updatedAt: string;
}

export interface GlobalConfig {
  defaultWorkflowId: string | null;
  templates: WorkflowTemplate[];
}

export interface ApprovalDecision {
  accountId: string;
  displayName: string;
  decision: "APPROVED" | "REJECTED";
  stageId: string;
  comment: string;
  pageVersion: number;
  timestamp: string;
}

export interface ReadConfirmation {
  accountId: string;
  displayName: string;
  pageVersion: number;
  confirmedAt: string;
}

export interface PageApprovalRecord {
  pageId: string;
  pageTitle: string;
  spaceKey: string;
  workflowId: string;
  state: ApprovalState;
  currentStageIndex: number;
  currentVersion: number;
  approvedVersion: number | null;
  approvedAt: string | null;
  expiresAt: string | null;
  decisions: ApprovalDecision[];
  readConfirmations: ReadConfirmation[];
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  pageId: string;
  pageTitle: string;
  spaceKey: string;
  pageVersion: number;
  actorAccountId: string;
  actorDisplayName: string;
  action: AuditAction;
  fromState: ApprovalState | null;
  toState: ApprovalState;
  comment: string;
}

export interface ComplianceSummary {
  totalTracked: number;
  approved: number;
  inReview: number;
  rejected: number;
  outdated: number;
  draft: number;
  expiringSoon: number;
  totalReadConfirmations: number;
}

export interface ConfluenceSpaceSummary {
  id: string;
  key: string;
  name: string;
}
