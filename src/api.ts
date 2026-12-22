import { z } from "zod";
import type { Catalog, SearchParams } from "./server.ts";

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
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Search API returned HTTP " + response.status);
  return page.parse(await response.json());
}

export const publicCatalog: Catalog = {
  search_repositories: params => read("repositories", params),
  search_skills: params => read("skills", params),
};
