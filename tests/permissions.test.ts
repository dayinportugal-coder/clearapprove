import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  app: vi.fn(),
  user: vi.fn(),
  fail: false,
  admin: false,
}));

vi.mock("@forge/kvs", () => ({
  kvs: {
    get: async (key: string) => structuredClone(mock.store.get(key)),
    set: async (key: string, value: unknown) => {
      mock.store.set(key, structuredClone(value));
    },
  },
}));

vi.mock("@forge/api", () => ({
  default: {
    asApp: () => {
      mock.app();
      throw new Error("Interactive requests must use the calling user");
    },
    asUser: () => ({ requestConfluence: mock.user }),
  },
  route: (parts: TemplateStringsArray, ...values: unknown[]) =>
    parts.reduce(
      (out, part, i) =>
        out + part + (i < values.length ? String(values[i]) : ""),
      ""
    ),
}));

import { handler } from "../src/backend/resolvers";
import { createInitialPageRecord } from "../src/core/workflowEngine";
import {
  appendAuditEntry,
  getGlobalConfig,
  savePageRecord,
  saveSpaceAssignments,
} from "../src/backend/storage";

const spaces = [
  { id: "10", key: "OPEN", name: "Open Space" },
  { id: "20", key: "PRIVATE", name: "Private Space" },
];
const pages = [
  { id: "1", title: "Visible Page", spaceId: "10", version: { number: 1 } },
  { id: "2", title: "Restricted Page", spaceId: "10", version: { number: 1 } },
  { id: "3", title: "Private Space Page", spaceId: "20", version: { number: 1 } },
];

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

async function call(functionKey: string, payload: Record<string, unknown> = {}) {
  return (await handler(
    { call: { functionKey, payload }, context: {} } as Parameters<typeof handler>[0],
    { principal: { accountId: "user-1" } }
  )) as any;
}

beforeEach(async () => {
  mock.store.clear();
  mock.fail = false;
  mock.admin = false;
  mock.app.mockClear();
  mock.user.mockReset();
  mock.user.mockImplementation(async (path: string) => {
    if (mock.fail) return response({}, 503);
    const url = new URL(path, "https://example.invalid");
    const allowedSpaces = spaces.filter((s) => mock.admin || s.id === "10");
    const allowedPages = pages.filter((p) => mock.admin || p.id === "1");
    if (url.pathname === "/wiki/rest/api/user/current") {
      return response({ accountId: "user-1", displayName: "Test User" });
    }
    if (url.pathname === "/wiki/api/v2/spaces") {
      const ids = url.searchParams.getAll("ids");
      const keys = url.searchParams.getAll("keys");
      return response({
        results: allowedSpaces.filter(
          (s) =>
            (ids.length === 0 || ids.includes(s.id)) &&
            (keys.length === 0 || keys.includes(s.key))
        ),
      });
    }
    if (url.pathname === "/wiki/api/v2/pages") {
      const ids = url.searchParams.getAll("id");
      return response({ results: allowedPages.filter((p) => ids.includes(p.id)) });
    }
    const page = url.pathname.match(/^\/wiki\/api\/v2\/pages\/(.+)$/);
    if (page) {
      const found = allowedPages.find((p) => p.id === page[1]);
      return found ? response(found) : response({}, 404);
    }
    const space = url.pathname.match(/^\/wiki\/api\/v2\/spaces\/(.+)$/);
    if (space) {
      const found = allowedSpaces.find((s) => s.id === space[1]);
      return found ? response(found) : response({}, 404);
    }
    return response({}, 404);
  });

  const config = await getGlobalConfig();
  const workflowId = config.templates[0].id;
  await saveSpaceAssignments(
    Object.fromEntries(
      spaces.map((s) => [
        s.key,
        {
          spaceKey: s.key,
          spaceName: s.name,
          workflowId,
          inheritGlobalDefault: false,
          updatedAt: "2026-12-28T00:00:00.000Z",
        },
      ])
    )
  );
  for (const p of pages) {
    const spaceKey = p.spaceId === "10" ? "OPEN" : "PRIVATE";
    await savePageRecord(
      createInitialPageRecord({
        pageId: p.id,
        pageTitle: p.title,
        spaceKey,
        workflowId,
        currentVersion: 1,
        nowIso: "2026-12-28T00:00:00.000Z",
      })
    );
    await appendAuditEntry({
      id: "audit-" + p.id,
      timestamp: "2026-12-28T00:00:00.000Z",
      pageId: p.id,
      pageTitle: p.title,
      spaceKey,
      pageVersion: 1,
      actorAccountId: "user-1",
      actorDisplayName: "Test User",
      action: "SUBMITTED_FOR_REVIEW",
      fromState: "DRAFT",
      toState: "IN_REVIEW",
      comment: "",
    });
  }
});

function expectOnlyVisible(value: unknown) {
  const text = JSON.stringify(value);
  expect(text).toContain("Visible Page");
  expect(text).not.toContain("Restricted Page");
  expect(text).not.toContain("Private Space Page");
  expect(text).not.toContain("Private Space");
  expect(mock.app).not.toHaveBeenCalled();
}

describe("ClearApprove user permissions", () => {
  it("returns only visible spaces, pages and audit entries in the dashboard", async () => {
    const data = await call("getGlobalDashboard");
    expectOnlyVisible(data);
    expect(data.records).toHaveLength(1);
    expect(data.auditLog).toHaveLength(1);
    expect(data.summary.totalTracked).toBe(1);
    expect(Object.keys(data.assignments)).toEqual(["OPEN"]);
  });

  it("filters every export format", async () => {
    for (const format of ["audit-csv", "compliance-csv", "json"]) {
      expectOnlyVisible(await call("exportComplianceData", { format }));
    }
  });

  it("shows all accessible content to a user with full access", async () => {
    mock.admin = true;
    const data = await call("getGlobalDashboard");
    expect(data.records).toHaveLength(3);
    expect(data.spaces).toHaveLength(2);
    expect(mock.app).not.toHaveBeenCalled();
  });

  it("allows page actions on a visible page", async () => {
    const data = await call("getPageApproval", { pageId: "1" });
    expect(data.record.pageTitle).toBe("Visible Page");
    const submitted = await call("submitPageForReview", { pageId: "1" });
    expect(submitted.ok).toBe(true);
    expect(mock.app).not.toHaveBeenCalled();
  });

  it("denies access to unavailable pages without changing stored data", async () => {
    const before = structuredClone([...mock.store.entries()]);
    for (const fn of [
      "getPageApproval",
      "submitPageForReview",
      "approvePage",
      "rejectPage",
      "confirmPageRead",
    ]) {
      await expect(call(fn, { pageId: "2" })).rejects.toThrow(
        "do not have permission"
      );
    }
    expect([...mock.store.entries()]).toEqual(before);
  });

  it("filters space views and protects inaccessible space settings", async () => {
    const data = await call("getSpaceConfig", { spaceKey: "OPEN" });
    expectOnlyVisible(data);
    const before = structuredClone([...mock.store.entries()]);
    await expect(call("getSpaceConfig", { spaceKey: "PRIVATE" })).rejects.toThrow();
    await expect(
      call("saveSpaceOverride", {
        spaceKey: "PRIVATE",
        workflowId: null,
        inheritGlobalDefault: true,
      })
    ).rejects.toThrow();
    expect([...mock.store.entries()]).toEqual(before);
  });

  it("assigns workflows only to visible spaces and preserves other assignments", async () => {
    const config = await getGlobalConfig();
    const before = structuredClone(
      mock.store.get("clearapprove:space-assignments") as Record<string, unknown>
    );
    const data = await call("assignWorkflowToSpaces", {
      workflowId: config.templates[0].id,
      applyToAllSpaces: true,
    });
    expect(data.ok).toBe(true);
    expect(data.assignedCount).toBe(1);
    expect(Object.keys(data.assignments)).toEqual(["OPEN"]);
    const after = mock.store.get("clearapprove:space-assignments") as Record<
      string,
      unknown
    >;
    expect(after.PRIVATE).toEqual(before.PRIVATE);
    expect(mock.app).not.toHaveBeenCalled();
  });

  it("does not expose stored content when Confluence cannot verify access", async () => {
    mock.fail = true;
    const data = await call("getGlobalDashboard");
    expect(data.records).toEqual([]);
    expect(data.auditLog).toEqual([]);
    expect(data.assignments).toEqual({});
    const exported = await call("exportComplianceData", { format: "json" });
    expect(JSON.parse(exported.content).pages).toEqual([]);
    await expect(call("getPageApproval", { pageId: "1" })).rejects.toThrow();
    expect(mock.app).not.toHaveBeenCalled();
  });
});
