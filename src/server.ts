import {
  createMcpHandler,
  isJsonContentType,
  isLegacyRequest,
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { z } from "zod";

export const VERSION = "1.4.0";
const site = "https://www.skillleaderboard.com";
const limits = { maxRequestBodySize: 16_384 };

const inputSchema = z.strictObject({
  q: z.string().max(200).optional().describe("Search terms such as 'code review'. Spaces, hyphens and underscores match alike. Omit to browse."),
  repo: z.string().trim().min(1).max(200).optional().describe("Exact owner/repository."),
  category: z.string().trim().min(1).max(100).optional().describe("Primary or secondary category, e.g. Code Quality."),
  agent: z.string().trim().min(1).max(80).optional().describe("Supported agent, e.g. Codex."),
  sort: z.enum(["trending", "stars7d"]).optional().describe("Order by repository weekly growth rate or net stars gained."),
  format: z.enum(["full", "compact"]).default("full").describe("Use compact with limit 5 for a concise preview. Full preserves all metadata."),
  limit: z.number().int().min(1).max(100).default(25).describe("Results per page. Use a small limit for previews."),
  offset: z.number().int().min(0).max(10000).default(0).describe("Number of matching results to skip."),
});

const skillSchema = inputSchema.extend({
  details: z.boolean().optional().describe("Also search published descriptions and show available summaries, token counts and repository metrics."),
  maxTokens: z.number().int().min(1).max(524288).optional().describe("Only skills with a known SKILL.md token count at or below this limit."),
});

const tools = {
  search_repositories: "Find agent skill repositories by name, description or category. Returns leaderboard rank, stars, recent changes and compatible agents in rank order by default.",
  search_skills: "Find individual agent skills by name, repository or file path. Exact skill names rank first by default. Returns the repository, skill name, path and upstream GitHub URL, without file contents.",
};

export type SearchParams = Omit<z.infer<typeof skillSchema>, "format" | "q"> & { q: string };
export type SearchPage = {
  snapshotDate: string;
  total: number;
  limit: number;
  offset: number;
  data: readonly unknown[];
};
export type Catalog = Record<keyof typeof tools, (params: SearchParams) => Promise<SearchPage>>;

const outputSchema = z.object({
  snapshotDate: z.string(),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  data: z.array(z.looseObject({ repo: z.string() })),
});

function compact(name: keyof Catalog, page: SearchPage, params: SearchParams) {
  const data = page.data.map(row => {
    const { repo, rank, category, stars, stars7d, delta7dPct, description, compatibleAgents, name: skill, url, tokenCount } = row as Record<string, unknown>;
    return name === "search_repositories"
      ? { repo, rank, category, stars, stars7d, description, compatibleAgents, ...(params.sort === "trending" && { delta7dPct }) }
      : { repo, name: skill, url, tokenCount, ...(params.details && { description }),
          ...((params.details || params.sort) && { stars7d, delta7dPct }) };
  });
  return { ...page, data };
}

export function createServer(catalog: Catalog) {
  const server = new McpServer({
    name: "skill-leaderboard",
    title: "Skill Leaderboard",
    version: VERSION,
    websiteUrl: site + "/developers",
  }, { capabilities: { tools: { listChanged: false } } });

  for (const name of Object.keys(tools) as (keyof typeof tools)[]) {
    server.registerTool(name, {
      description: tools[name],
      inputSchema: name === "search_skills" ? skillSchema : inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    }, async ({ q, format, ...options }) => {
      try {
        const params = { ...options, q: q?.trim() ?? "" };
        const page = await catalog[name](params);
        const result = format === "compact" ? compact(name, page, params) : page;
        return { structuredContent: result, content: [{ type: "text" as const, text: JSON.stringify(result) }] };
      } catch {
        return {
          isError: true,
          content: [{ type: "text" as const, text: "Published catalog unavailable. Please retry later." }],
        };
      }
    });
  }
  return server;
}

// Stateless initialize clients expect one JSON response per request.
async function legacyPost(request: Request, catalog: Catalog) {
  const server = createServer(catalog);
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true, ...limits });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

export function createHttpHandler(catalog: Catalog, allowedOrigins: readonly string[] = [site]) {
  const allowed = new Set(allowedOrigins);
  const modern = createMcpHandler(() => createServer(catalog), {
    legacy: "reject", maxSubscriptions: 0, ...limits,
  });

  return async function handleMcp(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return new Response("Use Streamable HTTP POST.", { status: 405, headers: { Allow: "POST" } });
    }
    const origin = request.headers.get("origin");
    if (origin !== null && !allowed.has(origin)) {
      return new Response("Forbidden origin", { status: 403 });
    }
    if (!isJsonContentType(request.headers.get("content-type"))) {
      return new Response("Expected application/json", { status: 415 });
    }

    const response = await isLegacyRequest(request, undefined, limits)
      ? await legacyPost(request, catalog)
      : await modern.fetch(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
}
