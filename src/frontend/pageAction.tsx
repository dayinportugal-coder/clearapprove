import React, { useCallback, useEffect, useState } from "react";
import ForgeReconciler, {
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
  Inline,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  TextArea,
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

function PageActionApp() {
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
    return <Spinner size="large" />;
  }

  const { record, template, currentUserConfirmedRead, auditLog } = data;

  return (
    <Stack space="space.250">
      <Inline space="space.150" alignBlock="center">
        <Heading as="h3">ClearApprove Sign-Off &amp; Audit History</Heading>
        <StateLozenge state={record.state} />
      </Inline>

      <Text>
        Page: {record.pageTitle} (v{record.currentVersion}) | Workflow:{" "}
        {template ? template.name : "Not configured"} | Approved Version:{" "}
        {record.approvedVersion ? `v${record.approvedVersion}` : "None"} | Expires:{" "}
        {formatDateShort(record.expiresAt)}
      </Text>

      {feedback && (
        <SectionMessage appearance="information">
          <Text>{feedback}</Text>
        </SectionMessage>
      )}

      <TextArea
        placeholder="Add an audit comment for your sign-off decision..."
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />

      <ButtonGroup>
        {record.state !== "IN_REVIEW" && (
          <Button
            appearance="primary"
            isDisabled={busy}
            onClick={() => void runAction("submitPageForReview", "Submitted for review.")}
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
              onClick={() => void runAction("rejectPage", "Rejected.")}
            >
              Reject
            </Button>
          </>
        )}
        <Button
          isDisabled={busy || currentUserConfirmedRead}
          onClick={() => void runAction("confirmPageRead", "Read confirmation saved.")}
        >
          {currentUserConfirmedRead
            ? "Read Confirmed ✓"
            : "I have read and understood this version"}
        </Button>
      </ButtonGroup>

      <DynamicTable
        caption="Page Audit Trail"
        head={{
          cells: [
            { key: "time", content: "Timestamp (UTC)" },
            { key: "actor", content: "Actor" },
            { key: "action", content: "Action" },
            { key: "ver", content: "Version" },
            { key: "comment", content: "Comment" },
          ],
        }}
        rows={auditLog.map((e) => ({
          key: e.id,
          cells: [
            { key: "time", content: e.timestamp.replace("T", " ").slice(0, 19) },
            { key: "actor", content: e.actorDisplayName },
            { key: "action", content: e.action },
            { key: "ver", content: `v${e.pageVersion}` },
            { key: "comment", content: e.comment },
          ],
        }))}
        emptyView={<Text>No audit entries for this page yet.</Text>}
      />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <PageActionApp />
  </React.StrictMode>
);
