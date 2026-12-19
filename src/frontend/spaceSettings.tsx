import React, { useCallback, useEffect, useState } from "react";
import ForgeReconciler, {
  Button,
  DynamicTable,
  Heading,
  Inline,
  Label,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  Toggle,
  useProductContext,
} from "@forge/react";
import { invoke } from "@forge/bridge";
import type {
  PageApprovalRecord,
  SpaceAssignment,
  WorkflowTemplate,
} from "../core/types";
import { formatDateShort, StateLozenge } from "./shared";

interface SpaceConfigPayload {
  spaceKey: string;
  assignment: SpaceAssignment | null;
  activeTemplate: WorkflowTemplate | null;
  templates: WorkflowTemplate[];
  globalDefaultWorkflowId: string | null;
  records: PageApprovalRecord[];
}

function SpaceSettingsApp() {
  const context = useProductContext();
  const spaceKey =
    (context?.extension as { space?: { key?: string } } | undefined)?.space?.key ?? "";

  const [data, setData] = useState<SpaceConfigPayload | null>(null);
  const [inheritGlobal, setInheritGlobal] = useState(true);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>("");
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!spaceKey) return;
    const res = await invoke<SpaceConfigPayload>("getSpaceConfig", { spaceKey });
    setData(res);
    setInheritGlobal(res.assignment ? res.assignment.inheritGlobalDefault : true);
    setSelectedWorkflowId(
      res.assignment?.workflowId ?? res.activeTemplate?.id ?? res.templates[0]?.id ?? ""
    );
  }, [spaceKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    await invoke("saveSpaceOverride", {
      spaceKey,
      workflowId: inheritGlobal ? null : selectedWorkflowId,
      inheritGlobalDefault: inheritGlobal,
    });
    setMessage("Space workflow settings saved.");
    await load();
  };

  if (!spaceKey || !data) {
    return <Spinner size="large" />;
  }

  const options = data.templates.map((t) => ({ label: t.name, value: t.id }));

  return (
    <Stack space="space.250">
      <Heading as="h2">ClearApprove — Space Settings ({spaceKey})</Heading>
      {message && (
        <SectionMessage appearance="success">
          <Text>{message}</Text>
        </SectionMessage>
      )}

      <Inline space="space.150" alignBlock="center">
        <Toggle
          isChecked={inheritGlobal}
          onChange={() => setInheritGlobal((v) => !v)}
        />
        <Text>Inherit Global Default Workflow</Text>
      </Inline>

      {!inheritGlobal && (
        <Stack space="space.050">
          <Label labelFor="space-wf">Space Override Workflow</Label>
          <Select
            inputId="space-wf"
            options={options}
            value={options.find((o) => o.value === selectedWorkflowId)}
            onChange={(opt) => {
              if (opt && !Array.isArray(opt)) setSelectedWorkflowId(String(opt.value));
            }}
          />
        </Stack>
      )}

      <Inline>
        <Button appearance="primary" onClick={() => void handleSave()}>
          Save Space Settings
        </Button>
      </Inline>

      <DynamicTable
        caption="Tracked Pages in This Space"
        head={{
          cells: [
            { key: "title", content: "Page" },
            { key: "state", content: "Status" },
            { key: "ver", content: "Approved / Current" },
            { key: "exp", content: "Expires" },
            { key: "reads", content: "Read Confirmations" },
          ],
        }}
        rows={data.records.map((r) => ({
          key: r.pageId,
          cells: [
            { key: "title", content: r.pageTitle },
            { key: "state", content: <StateLozenge state={r.state} /> },
            { key: "ver", content: `v${r.approvedVersion ?? "—"} / v${r.currentVersion}` },
            { key: "exp", content: formatDateShort(r.expiresAt) },
            { key: "reads", content: String(r.readConfirmations.length) },
          ],
        }))}
        emptyView={<Text>No tracked pages in this space yet.</Text>}
      />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <SpaceSettingsApp />
  </React.StrictMode>
);
