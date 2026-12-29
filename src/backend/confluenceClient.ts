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
      .asUser()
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
      .asUser()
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
      let spaceReadable = false;
      try {
        const spaceRes = await api
          .asUser()
          .requestConfluence(route`/wiki/api/v2/spaces/${data.spaceId}`, {
            headers: { Accept: "application/json" },
          });
        if (spaceRes.ok) {
          spaceReadable = true;
          const spaceData = (await spaceRes.json()) as { key?: string };
          if (spaceData.key) spaceKey = spaceData.key;
        }
      } catch {
        return null;
      }
      // Do not continue if the calling user cannot read the corresponding space.
      if (!spaceReadable) return null;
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

// Permission checks are scoped to a single resolver invocation; never cache across users.
export interface Visibility {
  pages: Map<string, string>; // visible page ID -> current space ID
  spacesById: Map<string, string>; // visible space ID -> space key
  spaceKeys: Set<string>;
}

async function fetchVisibleCollection(
  kind: "pages" | "spaces-id" | "spaces-key",
  values: string[]
): Promise<Array<{ id?: string; key?: string; spaceId?: string }>> {
  const results: Array<{ id?: string; key?: string; spaceId?: string }> = [];
  for (let offset = 0; offset < values.length; offset += 50) {
    const batch = values.slice(offset, offset + 50);
    const cursors = new Set<string>();
    let cursor: string | null = null;
    try {
      do {
        const params = new URLSearchParams();
        const filter = kind === "pages" ? "id" : kind === "spaces-id" ? "ids" : "keys";
        for (const value of batch) params.append(filter, value);
        params.set("limit", "100");
        if (cursor !== null) params.set("cursor", cursor);
        const url = kind === "pages"
          ? route`/wiki/api/v2/pages?${params}`
          : route`/wiki/api/v2/spaces?${params}`;
        const res = await api.asUser().requestConfluence(url, {
          headers: { Accept: "application/json" },
        });
        if (!res.ok) break;
        const data = (await res.json()) as {
          results?: Array<{ id?: string; key?: string; spaceId?: string }>;
          _links?: { next?: string };
        };
        results.push(...(data.results ?? []));
        const next = data._links?.next;
        cursor = next
          ? new URL(next, "https://confluence.invalid").searchParams.get("cursor")
          : null;
        if (cursor !== null) {
          if (cursors.has(cursor)) break;
          cursors.add(cursor);
        }
      } while (cursor !== null);
    } catch {
      // Fail closed for any items that could not be verified.
    }
  }
  return results;
}

export async function getVisibleSpacesByKey(keys: string[]): Promise<Set<string>> {
  const requested = new Set(keys.filter(Boolean).map(String));
  const visible = new Set<string>();
  if (requested.size === 0) return visible;
  const spaces = await fetchVisibleCollection("spaces-key", [...requested]);
  for (const space of spaces) {
    if (space.key && requested.has(String(space.key))) visible.add(String(space.key));
  }
  return visible;
}

export async function getVisiblePages(
  pageIds: string[],
  extraSpaceKeys: string[] = []
): Promise<Visibility> {
  const requested = new Set(pageIds.filter(Boolean).map(String));
  const pages = new Map<string, string>();
  const spacesById = new Map<string, string>();
  const numericIds = [...requested].filter((id) => /^\d+$/.test(id));
  const [pageResults, spaceKeys] = await Promise.all([
    fetchVisibleCollection("pages", numericIds),
    getVisibleSpacesByKey(extraSpaceKeys),
  ]);
  for (const page of pageResults) {
    if (page.id && page.spaceId && requested.has(String(page.id))) {
      pages.set(String(page.id), String(page.spaceId));
    }
  }
  const spaceIds = [...new Set(pages.values())].filter((id) => /^\d+$/.test(id));
  const requestedSpaces = new Set(spaceIds);
  const spaces = await fetchVisibleCollection("spaces-id", spaceIds);
  for (const space of spaces) {
    if (space.id && space.key && requestedSpaces.has(String(space.id))) {
      spacesById.set(String(space.id), String(space.key));
      spaceKeys.add(String(space.key));
    }
  }
  return { pages, spacesById, spaceKeys };
}

export function canViewStoredEntry(
  visibility: Visibility,
  entry: { pageId: string; spaceKey: string }
): boolean {
  const spaceId = visibility.pages.get(String(entry.pageId));
  if (!spaceId) return false;
  const currentSpace = visibility.spacesById.get(spaceId);
  return Boolean(
    currentSpace &&
    (entry.spaceKey === currentSpace || visibility.spaceKeys.has(entry.spaceKey))
  );
}
