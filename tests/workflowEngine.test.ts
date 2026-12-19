import { describe, expect, it } from "vitest";
import {
  computeComplianceSummary,
  createDefaultTemplates,
  createInitialPageRecord,
  evaluateExpiry,
  handlePageUpdated,
  recordDecision,
  recordReadConfirmation,
  resolveSpaceWorkflow,
  submitForReview,
  validateWorkflowTemplate,
} from "../src/core/workflowEngine";
import type { SpaceAssignment, WorkflowTemplate } from "../src/core/types";

const NOW = "2026-12-19T12:00:00.000Z";
const ALICE = { accountId: "acc-alice", displayName: "Alice Silva" };
const BOB = { accountId: "acc-bob", displayName: "Bob Costa" };
const CAROL = { accountId: "acc-carol", displayName: "Carol Lima" };

describe("ClearApprove Workflow Engine", () => {
  it("validates workflow templates visually without JSON", () => {
    const defaults = createDefaultTemplates(NOW);
    expect(defaults.length).toBe(3);
    expect(validateWorkflowTemplate(defaults[0])).toEqual([]);

    const errs = validateWorkflowTemplate({
      name: "A",
      stages: [],
      reviewIntervalDays: 0,
    });
    expect(errs.length).toBe(3);
  });

  it("resolves global default and per-space overrides cleanly", () => {
    const templates = createDefaultTemplates(NOW);
    const assignments: Record<string, SpaceAssignment> = {
      ENG: {
        spaceKey: "ENG",
        spaceName: "Engineering",
        workflowId: templates[2].id,
        inheritGlobalDefault: false,
        updatedAt: NOW,
      },
      HR: {
        spaceKey: "HR",
        spaceName: "Human Resources",
        workflowId: null,
        inheritGlobalDefault: true,
        updatedAt: NOW,
      },
    };

    expect(resolveSpaceWorkflow("ENG", assignments, templates[0].id, templates)?.id).toBe(
      templates[2].id
    );
    expect(resolveSpaceWorkflow("HR", assignments, templates[0].id, templates)?.id).toBe(
      templates[0].id
    );
    expect(resolveSpaceWorkflow("NEW", assignments, templates[0].id, templates)?.id).toBe(
      templates[0].id
    );
  });

  it("handles multi-stage approval, expiry calculation, and audit entries", () => {
    const template = createDefaultTemplates(NOW)[0]; // 2 stages, 365d expiry
    let record = createInitialPageRecord({
      pageId: "1001",
      pageTitle: "Information Security Policy",
      spaceKey: "SEC",
      workflowId: template.id,
      currentVersion: 3,
      nowIso: NOW,
    });

    const sub = submitForReview(record, template, ALICE, "Ready for Q4 audit", NOW);
    record = sub.record;
    expect(record.state).toBe("IN_REVIEW");
    expect(record.currentStageIndex).toBe(0);
    expect(sub.auditEntry.action).toBe("SUBMITTED_FOR_REVIEW");

    // Stage 1 approval advances to stage 2
    const stage1 = recordDecision(record, template, BOB, "APPROVED", "Peer looks good", NOW);
    record = stage1.record;
    expect(record.state).toBe("IN_REVIEW");
    expect(record.currentStageIndex).toBe(1);
    expect(stage1.auditEntry.action).toBe("STAGE_APPROVED");

    // Stage 2 approval finalizes approval and sets 365d expiry
    const stage2 = recordDecision(record, template, CAROL, "APPROVED", "Compliant", NOW);
    record = stage2.record;
    expect(record.state).toBe("APPROVED");
    expect(record.approvedVersion).toBe(3);
    expect(record.expiresAt).toBe("2027-12-19T12:00:00.000Z");
    expect(stage2.auditEntry.action).toBe("APPROVED");
  });

  it("enforces restricted approvers and supports rejection + resubmission", () => {
    const restricted: WorkflowTemplate = {
      ...createDefaultTemplates(NOW)[1],
      stages: [
        {
          id: "st-sec",
          name: "Security Officer",
          approverAccountIds: [CAROL.accountId],
          minApprovals: 1,
        },
      ],
    };

    let record = createInitialPageRecord({
      pageId: "1002",
      pageTitle: "Access Control SOP",
      spaceKey: "SEC",
      workflowId: restricted.id,
      currentVersion: 1,
      nowIso: NOW,
    });

    record = submitForReview(record, restricted, ALICE, "", NOW).record;

    expect(() =>
      recordDecision(record, restricted, BOB, "APPROVED", "Trying", NOW)
    ).toThrow(/not an assigned approver/);

    const rej = recordDecision(record, restricted, CAROL, "REJECTED", "Missing MFA section", NOW);
    expect(rej.record.state).toBe("REJECTED");
    expect(rej.auditEntry.action).toBe("REJECTED");

    const resub = submitForReview(rej.record, restricted, ALICE, "Added MFA", NOW);
    expect(resub.record.state).toBe("IN_REVIEW");
  });

  it("auto-resets approved pages to OUTDATED on edit when enabled", () => {
    const tpl = createDefaultTemplates(NOW)[0]; // autoResetOnEdit: true
    let record = createInitialPageRecord({
      pageId: "1003",
      pageTitle: "Incident Response Plan",
      spaceKey: "OPS",
      workflowId: tpl.id,
      currentVersion: 2,
      nowIso: NOW,
    });
    record = submitForReview(record, tpl, ALICE, "", NOW).record;
    record = recordDecision(record, tpl, BOB, "APPROVED", "", NOW).record;
    record = recordDecision(record, tpl, CAROL, "APPROVED", "", NOW).record;
    expect(record.state).toBe("APPROVED");

    const edited = handlePageUpdated(record, tpl, 3, "Incident Response Plan v3", ALICE, NOW);
    expect(edited.record.state).toBe("OUTDATED");
    expect(edited.record.approvedVersion).toBe(2);
    expect(edited.record.currentVersion).toBe(3);
    expect(edited.auditEntry?.action).toBe("AUTO_RESET_ON_EDIT");

    // When autoResetOnEdit is false, state stays APPROVED
    const noResetTpl = { ...tpl, autoResetOnEdit: false };
    const noReset = handlePageUpdated(record, noResetTpl, 3, "Minor typo", ALICE, NOW);
    expect(noReset.record.state).toBe("APPROVED");
    expect(noReset.auditEntry).toBeNull();
  });

  it("expires pages past reviewIntervalDays and computes compliance summary", () => {
    const tpl = createDefaultTemplates(NOW)[1]; // 180d
    let record = createInitialPageRecord({
      pageId: "1004",
      pageTitle: "Backup Policy",
      spaceKey: "OPS",
      workflowId: tpl.id,
      currentVersion: 1,
      nowIso: NOW,
    });
    record = submitForReview(record, tpl, ALICE, "", NOW).record;
    record = recordDecision(record, tpl, BOB, "APPROVED", "", NOW).record;

    // 10 days before expiry -> still approved, counted as expiringSoon
    const soonCheck = computeComplianceSummary([record], "2027-06-07T12:00:00.000Z", 30);
    expect(soonCheck.approved).toBe(1);
    expect(soonCheck.expiringSoon).toBe(1);

    // After expiry -> AUTO_EXPIRED
    const expired = evaluateExpiry(record, "2027-06-20T12:00:00.000Z");
    expect(expired.expired).toBe(true);
    expect(expired.record.state).toBe("OUTDATED");
    expect(expired.auditEntry?.action).toBe("AUTO_EXPIRED");
  });

  it("records and deduplicates read confirmations per user and version", () => {
    const tpl = createDefaultTemplates(NOW)[0];
    const record = createInitialPageRecord({
      pageId: "1005",
      pageTitle: "Remote Work Policy",
      spaceKey: "HR",
      workflowId: tpl.id,
      currentVersion: 4,
      nowIso: NOW,
    });

    const r1 = recordReadConfirmation(record, ALICE, NOW);
    expect(r1.alreadyConfirmed).toBe(false);
    expect(r1.record.readConfirmations.length).toBe(1);

    const r2 = recordReadConfirmation(r1.record, ALICE, NOW);
    expect(r2.alreadyConfirmed).toBe(true);
    expect(r2.record.readConfirmations.length).toBe(1);
  });
});
