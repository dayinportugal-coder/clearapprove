import api, { route } from "@forge/api";
import type { Actor, ConfluenceSpaceSummary } from "../core/types";

export interface PageMetadata {
  pageId: string;
  title: string;
  spaceKey: string;
  spaceId: string;
  version: number;
}

export async function getCurrentUser(): Promise<Actor> {
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/rest/api/user/current`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        accountId?: string;
        displayName?: string;
        publicName?: string;
      };
      return {
        accountId: data.accountId ?? "unknown",
        displayName: data.displayName ?? data.publicName ?? "Confluence User",
      };
    }
  } catch {
    // Fallback below
  }
  return { accountId: "unknown", displayName: "Confluence User" };
}

export async function listConfluenceSpaces(): Promise<ConfluenceSpaceSummary[]> {
  try {
    const res = await api
      .asApp()
      .requestConfluence(route`/wiki/api/v2/spaces?limit=100&status=current`, {
        headers: { Accept: "application/json" },
      });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{ id?: string; key?: string; name?: string }>;
    };
    return (data.results ?? [])
      .filter((s) => Boolean(s.key))
      .map((s) => ({
        id: String(s.id ?? s.key),
        key: String(s.key),
        name: String(s.name ?? s.key),
      }));
  } catch {
    return [];
  }
}

export async function getPageMetadata(pageId: string): Promise<PageMetadata | null> {
  try {
    const res = await api
      .asApp()
      .requestConfluence(route`/wiki/api/v2/pages/${pageId}`, {
        headers: { Accept: "application/json" },
      });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      id?: string;
      title?: string;
      spaceId?: string;
      version?: { number?: number };
    };

    let spaceKey = String(data.spaceId ?? "UNKNOWN");
    if (data.spaceId) {
      try {
        const spaceRes = await api
          .asApp()
          .requestConfluence(route`/wiki/api/v2/spaces/${data.spaceId}`, {
            headers: { Accept: "application/json" },
          });
        if (spaceRes.ok) {
          const spaceData = (await spaceRes.json()) as { key?: string };
          if (spaceData.key) spaceKey = spaceData.key;
        }
      } catch {
        // keep spaceId fallback
      }
    }

    return {
      pageId: String(data.id ?? pageId),
      title: String(data.title ?? `Page ${pageId}`),
      spaceKey,
      spaceId: String(data.spaceId ?? ""),
      version: Number(data.version?.number ?? 1),
    };
  } catch {
    return null;
  }
}
