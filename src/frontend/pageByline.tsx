import React, { useCallback, useEffect, useState } from "react";
import ForgeReconciler, {
  Button,
  ButtonGroup,
  Heading,
  Inline,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Textfield,
  useProductContext,
} from "@forge/react";
import { invoke } from "@forge/bridge";
import type {
  Actor,
  AuditLogEntry,
  PageApprovalRecord,
  WorkflowTemplate,
} from "../core/types";
import { formatDateShort, StateLozenge } from "./shared";

interface PageApprovalPayload {
  record: PageApprovalRecord;
  template: WorkflowTemplate | null;
  actor: Actor;
  currentUserConfirmedRead: boolean;
  auditLog: AuditLogEntry[];
}

function PageBylineApp() {
  const context = useProductContext();
  const pageId =
    (context?.extension as { content?: { id?: string } } | undefined)?.content?.id ?? "";

  const [data, setData] = useState<PageApprovalPayload | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!pageId) return;
    const res = await invoke<PageApprovalPayload>("getPageApproval", { pageId });
    setData(res);
  }, [pageId]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (fn: string, successMsg: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await invoke<{ ok: boolean; error?: string }>(fn, {
        pageId,
        comment,
      });
      if (!res.ok) {
        setFeedback(res.error ?? "Action failed.");
      } else {
        setComment("");
        setFeedback(successMsg);
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  if (!pageId || !data) {
    return <Spinner size="medium" />;
  }

  const { record, template, currentUserConfirmedRead } = data;
  const activeStage = template?.stages[record.currentStageIndex];
  const currentVersionReads = record.readConfirmations.filter(
    (rc) => rc.pageVersion === record.currentVersion
  ).length;

  return (
    <Stack space="space.200">
      <Inline space="space.150" alignBlock="center">
        <Heading as="h4">ClearApprove</Heading>
        <StateLozenge state={record.state} />
      </Inline>

      <Text>
        Workflow: {template ? template.name : "Not configured"} | Version: v{record.currentVersion}
        {record.approvedVersion ? ` (Approved: v${record.approvedVersion})` : ""}
        {record.expiresAt ? ` | Expires: ${formatDateShort(record.expiresAt)}` : ""}
      </Text>

      {record.state === "IN_REVIEW" && activeStage && (
        <Text>
          Current Stage: {activeStage.name} (Stage {record.currentStageIndex + 1} of{" "}
          {template?.stages.length ?? 1})
        </Text>
      )}

      {feedback && (
        <SectionMessage appearance="information">
          <Text>{feedback}</Text>
        </SectionMessage>
      )}

      <Textfield
        placeholder="Optional approval / review comment..."
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />

      <ButtonGroup>
        {record.state !== "IN_REVIEW" && (
          <Button
            appearance="primary"
            isDisabled={busy}
            onClick={() => void runAction("submitPageForReview", "Page submitted for review.")}
          >
            Submit for Review
          </Button>
        )}
        {record.state === "IN_REVIEW" && (
          <>
            <Button
              appearance="primary"
              isDisabled={busy}
              onClick={() => void runAction("approvePage", "Approval recorded.")}
            >
              Approve
            </Button>
            <Button
              appearance="danger"
              isDisabled={busy}
              onClick={() => void runAction("rejectPage", "Page rejected.")}
            >
              Reject
            </Button>
          </>
        )}
      </ButtonGroup>

      <Stack space="space.100">
        <Text>
          Read Confirmations (v{record.currentVersion}): {currentVersionReads}
        </Text>
        <Inline>
          <Button
            isDisabled={busy || currentUserConfirmedRead}
            onClick={() =>
              void runAction(
                "confirmPageRead",
                "Read confirmation recorded for this version."
              )
            }
          >
            {currentUserConfirmedRead
              ? "Read Confirmed ✓"
              : "I have read and understood this version"}
          </Button>
        </Inline>
      </Stack>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <PageBylineApp />
  </React.StrictMode>
);
