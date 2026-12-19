import React, { useCallback, useEffect, useState } from "react";
import ForgeReconciler, {
  Box,
  Button,
  ButtonGroup,
  Checkbox,
  CodeBlock,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  Toggle,
  xcss,
} from "@forge/react";
import { invoke } from "@forge/bridge";
import type {
  AuditLogEntry,
  ComplianceSummary,
  ConfluenceSpaceSummary,
  GlobalConfig,
  PageApprovalRecord,
  SpaceAssignment,
  WorkflowStage,
  WorkflowTemplate,
} from "../core/types";
import { formatDateShort, StateLozenge } from "./shared";

interface DashboardPayload {
  config: GlobalConfig;
  assignments: Record<string, SpaceAssignment>;
  spaces: ConfluenceSpaceSummary[];
  records: PageApprovalRecord[];
  summary: ComplianceSummary;
  auditLog: AuditLogEntry[];
}

const cardStyle = xcss({
  backgroundColor: "elevation.surface.raised",
  padding: "space.200",
  borderRadius: "radius.medium",
  borderColor: "color.border",
  borderStyle: "solid",
  borderWidth: "border.width",
});

const INTERVAL_OPTIONS = [
  { label: "90 days (Quarterly)", value: "90" },
  { label: "180 days (Semi-Annual)", value: "180" },
  { label: "365 days (Annual — ISO 27001 / SOC 2)", value: "365" },
  { label: "No automatic expiry", value: "none" },
];

function GlobalSettingsApp() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    appearance: "success" | "error" | "information";
    text: string;
  } | null>(null);

  // Visual Workflow Builder state (zero JSON)
  const [editingId, setEditingId] = useState<string>("");
  const [wfName, setWfName] = useState("");
  const [wfDesc, setWfDesc] = useState("");
  const [wfAutoReset, setWfAutoReset] = useState(true);
  const [wfRequireRead, setWfRequireRead] = useState(true);
  const [wfInterval, setWfInterval] = useState<string>("365");
  const [wfSetDefault, setWfSetDefault] = useState(false);
  const [wfStages, setWfStages] = useState<WorkflowStage[]>([
    { id: "stage-1", name: "Peer Review", approverAccountIds: [], minApprovals: 1 },
  ]);

  // Multi-space assignment state
  const [assignWorkflowId, setAssignWorkflowId] = useState<string>("");
  const [selectedSpaceKeys, setSelectedSpaceKeys] = useState<Record<string, boolean>>({});

  // Export state
  const [exportOutput, setExportOutput] = useState<{
    filename: string;
    content: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await invoke<DashboardPayload>("getGlobalDashboard");
      setData(res);
      if (!assignWorkflowId && res.config.defaultWorkflowId) {
        setAssignWorkflowId(res.config.defaultWorkflowId);
      }
    } catch (err) {
      setBanner({
        appearance: "error",
        text: `Failed to load ClearApprove settings: ${String(err)}`,
      });
    } finally {
      setLoading(false);
    }
  }, [assignWorkflowId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const startEditTemplate = (tpl: WorkflowTemplate) => {
    setEditingId(tpl.id);
    setWfName(tpl.name);
    setWfDesc(tpl.description);
    setWfAutoReset(tpl.autoResetOnEdit);
    setWfRequireRead(tpl.requireReadConfirmation);
    setWfInterval(tpl.reviewIntervalDays ? String(tpl.reviewIntervalDays) : "none");
    setWfSetDefault(data?.config.defaultWorkflowId === tpl.id);
    setWfStages(tpl.stages.map((s) => ({ ...s })));
  };

  const resetBuilder = () => {
    setEditingId("");
    setWfName("");
    setWfDesc("");
    setWfAutoReset(true);
    setWfRequireRead(true);
    setWfInterval("365");
    setWfSetDefault(false);
    setWfStages([
      { id: `stage-${Date.now()}`, name: "Stage 1 Review", approverAccountIds: [], minApprovals: 1 },
    ]);
  };

  const handleSaveTemplate = async () => {
    const res = await invoke<{ ok: boolean; errors?: string[] }>("saveWorkflowTemplate", {
      template: {
        id: editingId,
        name: wfName,
        description: wfDesc,
        stages: wfStages,
        autoResetOnEdit: wfAutoReset,
        reviewIntervalDays: wfInterval === "none" ? null : Number(wfInterval),
        requireReadConfirmation: wfRequireRead,
      },
      setAsGlobalDefault: wfSetDefault,
    });
    if (!res.ok) {
      setBanner({
        appearance: "error",
        text: (res.errors ?? ["Could not save workflow."]).join(" "),
      });
      return;
    }
    setBanner({
      appearance: "success",
      text: `Workflow "${wfName}" saved successfully.`,
    });
    resetBuilder();
    await loadDashboard();
  };

  const handleDeleteTemplate = async (templateId: string) => {
    const res = await invoke<{ ok: boolean; errors?: string[] }>("deleteWorkflowTemplate", {
      templateId,
    });
    if (!res.ok) {
      setBanner({
        appearance: "error",
        text: (res.errors ?? ["Could not delete workflow."]).join(" "),
      });
      return;
    }
    setBanner({ appearance: "information", text: "Workflow template deleted." });
    await loadDashboard();
  };

  const handleAssignSpaces = async (applyToAllSpaces: boolean) => {
    if (!assignWorkflowId) return;
    const keys = Object.entries(selectedSpaceKeys)
      .filter(([, checked]) => checked)
      .map(([k]) => k);
    if (!applyToAllSpaces && keys.length === 0) {
      setBanner({
        appearance: "error",
        text: "Select at least one space, or click Assign to All Spaces.",
      });
      return;
    }
    const res = await invoke<{ ok: boolean; assignedCount?: number; error?: string }>(
      "assignWorkflowToSpaces",
      {
        workflowId: assignWorkflowId,
        applyToAllSpaces,
        spaceKeys: keys,
      }
    );
    if (!res.ok) {
      setBanner({ appearance: "error", text: res.error ?? "Assignment failed." });
      return;
    }
    setBanner({
      appearance: "success",
      text: applyToAllSpaces
        ? `Workflow assigned to all ${res.assignedCount ?? 0} spaces and set as global default.`
        : `Workflow assigned to ${res.assignedCount ?? 0} selected space(s).`,
    });
    await loadDashboard();
  };

  const handleExport = async (format: "audit-csv" | "compliance-csv" | "json") => {
    const res = await invoke<{ filename: string; content: string }>("exportComplianceData", {
      format,
    });
    setExportOutput(res);
  };

  if (loading || !data) {
    return (
      <Stack space="space.200">
        <Heading as="h2">ClearApprove — Global Document Approvals &amp; Compliance</Heading>
        <Spinner size="large" />
      </Stack>
    );
  }

  const templateOptions = data.config.templates.map((t) => ({
    label: t.name,
    value: t.id,
  }));

  const pageRows = data.records.map((r) => ({
    key: r.pageId,
    cells: [
      { key: "space", content: r.spaceKey },
      { key: "title", content: r.pageTitle },
      { key: "state", content: <StateLozenge state={r.state} /> },
      { key: "ver", content: `v${r.approvedVersion ?? "—"} / v${r.currentVersion}` },
      { key: "exp", content: formatDateShort(r.expiresAt) },
      { key: "reads", content: String(r.readConfirmations.length) },
    ],
  }));

  const auditRows = data.auditLog.slice(0, 50).map((e) => ({
    key: e.id,
    cells: [
      { key: "time", content: e.timestamp.replace("T", " ").slice(0, 19) },
      { key: "space", content: e.spaceKey },
      { key: "page", content: `${e.pageTitle} (v${e.pageVersion})` },
      { key: "actor", content: e.actorDisplayName },
      { key: "action", content: e.action },
      { key: "comment", content: e.comment },
    ],
  }));

  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading as="h1">ClearApprove — Document Approvals &amp; Compliance</Heading>
        <Text>
          Visual, zero-JSON approval workflows, one-click multi-space assignment, read
          confirmations, and ISO 27001 / SOC 2 audit trails — 100% Runs on Atlassian.
        </Text>
      </Stack>

      {banner && (
        <SectionMessage appearance={banner.appearance}>
          <Text>{banner.text}</Text>
        </SectionMessage>
      )}

      <Tabs id="clearapprove-global-tabs">
        <TabList>
          <Tab>Compliance Dashboard</Tab>
          <Tab>Visual Workflow Builder</Tab>
          <Tab>Multi-Space Assignment</Tab>
          <Tab>Audit Log &amp; Export</Tab>
        </TabList>

        <TabPanel>
          <Stack space="space.300">
            <Inline space="space.200" shouldWrap>
              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>Approved</Text>
                  <Heading as="h3">{String(data.summary.approved)}</Heading>
                </Stack>
              </Box>
              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>In Review</Text>
                  <Heading as="h3">{String(data.summary.inReview)}</Heading>
                </Stack>
              </Box>
              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>Outdated / Expired</Text>
                  <Heading as="h3">{String(data.summary.outdated)}</Heading>
                </Stack>
              </Box>
              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>Rejected</Text>
                  <Heading as="h3">{String(data.summary.rejected)}</Heading>
                </Stack>
              </Box>
              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>Expiring &lt;30d</Text>
                  <Heading as="h3">{String(data.summary.expiringSoon)}</Heading>
                </Stack>
              </Box>
              <Box xcss={cardStyle}>
                <Stack space="space.050">
                  <Text>Read Confirmations</Text>
                  <Heading as="h3">{String(data.summary.totalReadConfirmations)}</Heading>
                </Stack>
              </Box>
            </Inline>

            <DynamicTable
              caption="Tracked Confluence Pages Across All Spaces"
              head={{
                cells: [
                  { key: "space", content: "Space" },
                  { key: "title", content: "Page" },
                  { key: "state", content: "Status" },
                  { key: "ver", content: "Approved / Current" },
                  { key: "exp", content: "Expires" },
                  { key: "reads", content: "Reads" },
                ],
              }}
              rows={pageRows}
              emptyView={<Text>No pages tracked yet. Open any Confluence page and click ClearApprove.</Text>}
            />
          </Stack>
        </TabPanel>

        <TabPanel>
          <Stack space="space.300">
            <Heading as="h3">Existing Workflow Templates</Heading>
            {data.config.templates.map((tpl) => (
              <Box key={tpl.id} xcss={cardStyle}>
                <Stack space="space.100">
                  <Inline space="space.100" alignBlock="center">
                    <Heading as="h4">{tpl.name}</Heading>
                    {data.config.defaultWorkflowId === tpl.id && (
                      <Lozenge appearance="success">Global Default</Lozenge>
                    )}
                  </Inline>
                  <Text>{tpl.description || "No description"}</Text>
                  <Text>
                    Stages: {tpl.stages.map((s) => `${s.name} (min ${s.minApprovals})`).join(" → ")} | Auto-reset on edit:{" "}
                    {tpl.autoResetOnEdit ? "Yes" : "No"} | Expiry:{" "}
                    {tpl.reviewIntervalDays ? `${tpl.reviewIntervalDays} days` : "None"} | Read confirmation:{" "}
                    {tpl.requireReadConfirmation ? "Required" : "Optional"}
                  </Text>
                  <ButtonGroup>
                    <Button onClick={() => startEditTemplate(tpl)}>Edit Visually</Button>
                    <Button appearance="danger" onClick={() => void handleDeleteTemplate(tpl.id)}>
                      Delete
                    </Button>
                  </ButtonGroup>
                </Stack>
              </Box>
            ))}

            <Box xcss={cardStyle}>
              <Stack space="space.200">
                <Heading as="h3">
                  {editingId ? "Edit Workflow Template (Zero-JSON)" : "Create New Workflow Template (Zero-JSON)"}
                </Heading>

                <Stack space="space.050">
                  <Label labelFor="wf-name">Workflow Name</Label>
                  <Textfield
                    id="wf-name"
                    value={wfName}
                    onChange={(e) => setWfName(e.target.value)}
                    placeholder="e.g., ISO 27001 Policy Sign-Off"
                  />
                </Stack>

                <Stack space="space.050">
                  <Label labelFor="wf-desc">Description</Label>
                  <TextArea
                    id="wf-desc"
                    value={wfDesc}
                    onChange={(e) => setWfDesc(e.target.value)}
                    placeholder="Describe when teams should use this workflow..."
                  />
                </Stack>

                <Stack space="space.050">
                  <Label labelFor="wf-interval">Review / Expiry Cycle</Label>
                  <Select
                    inputId="wf-interval"
                    options={INTERVAL_OPTIONS}
                    value={INTERVAL_OPTIONS.find((o) => o.value === wfInterval)}
                    onChange={(opt) => {
                      if (opt && !Array.isArray(opt)) setWfInterval(String(opt.value));
                    }}
                  />
                </Stack>

                <Inline space="space.300">
                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      isChecked={wfAutoReset}
                      onChange={() => setWfAutoReset((v) => !v)}
                    />
                    <Text>Auto-reset to Outdated on page edit</Text>
                  </Inline>
                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      isChecked={wfRequireRead}
                      onChange={() => setWfRequireRead((v) => !v)}
                    />
                    <Text>Require Read Confirmations</Text>
                  </Inline>
                  <Inline space="space.100" alignBlock="center">
                    <Toggle
                      isChecked={wfSetDefault}
                      onChange={() => setWfSetDefault((v) => !v)}
                    />
                    <Text>Set as Global Default</Text>
                  </Inline>
                </Inline>

                <Stack space="space.150">
                  <Heading as="h4">Approval Stages</Heading>
                  {wfStages.map((stage, idx) => (
                    <Inline key={stage.id} space="space.150" alignBlock="end">
                      <Stack space="space.050">
                        <Label labelFor={`stage-name-${idx}`}>Stage {idx + 1} Name</Label>
                        <Textfield
                          id={`stage-name-${idx}`}
                          value={stage.name}
                          onChange={(e) => {
                            const next = [...wfStages];
                            next[idx] = { ...stage, name: e.target.value };
                            setWfStages(next);
                          }}
                        />
                      </Stack>
                      <Stack space="space.050">
                        <Label labelFor={`stage-min-${idx}`}>Min Approvals</Label>
                        <Textfield
                          id={`stage-min-${idx}`}
                          type="number"
                          value={String(stage.minApprovals)}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            const next = [...wfStages];
                            next[idx] = { ...stage, minApprovals: val };
                            setWfStages(next);
                          }}
                        />
                      </Stack>
                      {wfStages.length > 1 && (
                        <Button
                          appearance="subtle"
                          onClick={() => setWfStages(wfStages.filter((_, i) => i !== idx))}
                        >
                          Remove
                        </Button>
                      )}
                    </Inline>
                  ))}
                  <Box>
                    <Button
                      onClick={() =>
                        setWfStages([
                          ...wfStages,
                          {
                            id: `stage-${Date.now()}`,
                            name: `Stage ${wfStages.length + 1}`,
                            approverAccountIds: [],
                            minApprovals: 1,
                          },
                        ])
                      }
                    >
                      + Add Stage
                    </Button>
                  </Box>
                </Stack>

                <ButtonGroup>
                  <Button appearance="primary" onClick={() => void handleSaveTemplate()}>
                    Save Workflow
                  </Button>
                  <Button appearance="subtle" onClick={resetBuilder}>
                    Reset Form
                  </Button>
                </ButtonGroup>
              </Stack>
            </Box>
          </Stack>
        </TabPanel>

        <TabPanel>
          <Stack space="space.250">
            <Heading as="h3">One-Click Multi-Space Workflow Assignment</Heading>
            <Text>
              Deploy any global workflow template across all Confluence spaces in one click, or
              select specific spaces below — no per-space JSON editing required.
            </Text>

            <Stack space="space.050">
              <Label labelFor="assign-wf-select">Workflow Template to Deploy</Label>
              <Select
                inputId="assign-wf-select"
                options={templateOptions}
                value={templateOptions.find((o) => o.value === assignWorkflowId)}
                onChange={(opt) => {
                  if (opt && !Array.isArray(opt)) setAssignWorkflowId(String(opt.value));
                }}
              />
            </Stack>

            <ButtonGroup>
              <Button appearance="primary" onClick={() => void handleAssignSpaces(true)}>
                Assign to All Spaces ({data.spaces.length})
              </Button>
              <Button onClick={() => void handleAssignSpaces(false)}>
                Assign to Selected Spaces
              </Button>
            </ButtonGroup>

            <Stack space="space.100">
              <Heading as="h4">Confluence Spaces</Heading>
              {data.spaces.length === 0 ? (
                <Text>No spaces returned yet.</Text>
              ) : (
                data.spaces.map((sp) => {
                  const assigned = data.assignments[sp.key];
                  const assignedTpl = data.config.templates.find(
                    (t) => t.id === (assigned?.workflowId ?? data.config.defaultWorkflowId)
                  );
                  return (
                    <Inline key={sp.key} space="space.150" alignBlock="center">
                      <Checkbox
                        label={`${sp.name} (${sp.key})`}
                        isChecked={Boolean(selectedSpaceKeys[sp.key])}
                        onChange={() =>
                          setSelectedSpaceKeys((prev) => ({
                            ...prev,
                            [sp.key]: !prev[sp.key],
                          }))
                        }
                      />
                      <Lozenge appearance="default">
                        {assignedTpl ? assignedTpl.name : "Unassigned"}
                      </Lozenge>
                    </Inline>
                  );
                })
              )}
            </Stack>
          </Stack>
        </TabPanel>

        <TabPanel>
          <Stack space="space.250">
            <Heading as="h3">Immutable Audit Log &amp; Compliance Export</Heading>
            <ButtonGroup>
              <Button appearance="primary" onClick={() => void handleExport("audit-csv")}>
                Generate Audit Log CSV
              </Button>
              <Button onClick={() => void handleExport("compliance-csv")}>
                Generate Compliance Report CSV
              </Button>
              <Button onClick={() => void handleExport("json")}>
                Generate ISO 27001 / SOC 2 JSON
              </Button>
            </ButtonGroup>

            {exportOutput && (
              <Stack space="space.100">
                <Text>Export ready: {exportOutput.filename}</Text>
                <CodeBlock text={exportOutput.content} language="text" />
              </Stack>
            )}

            <DynamicTable
              caption="Recent Audit Trail"
              head={{
                cells: [
                  { key: "time", content: "Timestamp (UTC)" },
                  { key: "space", content: "Space" },
                  { key: "page", content: "Page" },
                  { key: "actor", content: "Actor" },
                  { key: "action", content: "Action" },
                  { key: "comment", content: "Comment" },
                ],
              }}
              rows={auditRows}
              emptyView={<Text>No audit events recorded yet.</Text>}
            />
          </Stack>
        </TabPanel>
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <GlobalSettingsApp />
  </React.StrictMode>
);
