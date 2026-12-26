import { z } from "zod";
import { discoveryPage, type Catalog, type SearchParams, type DiscoveryParams } from "./server.ts";

const page = z.object({
  snapshotDate: z.string(),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  data: z.array(z.unknown()),
});

// Only the declared public search parameters go over the wire. Tool input cannot
// choose the host, request path, headers, or redirect target.
async function read(resource: "repositories" | "skills", params: SearchParams) {
  const { q, limit, offset } = params;
  const url = new URL("https://www.skillleaderboard.com/api/v1/" + resource);
  if (q) url.searchParams.set("q", q);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  for (const key of ["repo", "category", "agent", "sort", "details", "maxTokens"] as const) {
    const value = params[key];
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return page.parse(await request(url));
}

async function request(url: URL, allowMissing = false) {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok && !(allowMissing && response.status === 404)) throw new Error("Catalog API returned HTTP " + response.status);
  return response.json();
}

async function discover(params: DiscoveryParams) {
  const path = "task" in params ? "recommendations" : "ids" in params ? "compare" : "skill";
  const url = new URL("https://www.skillleaderboard.com/api/v1/" + path);
  if ("task" in params) {
    url.searchParams.set("task", params.task);
    url.searchParams.set("limit", String(params.limit));
  } else if ("ids" in params) {
    for (const id of params.ids) url.searchParams.append("ids", id);
  } else {
    url.searchParams.set("id", params.id);
  }
  if (params.agent) url.searchParams.set("agent", params.agent);
  if ("format" in params && params.format === "compact") url.searchParams.set("format", params.format);
  return discoveryPage.parse(await request(url, path !== "recommendations"));
}

export const publicCatalog: Catalog = {
  discover,
  search_repositories: params => read("repositories", params),
  search_skills: params => read("skills", params),
};
