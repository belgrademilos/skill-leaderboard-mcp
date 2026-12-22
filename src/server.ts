import {
  createMcpHandler,
  isJsonContentType,
  isLegacyRequest,
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { z } from "zod";

export const VERSION = "1.3.0";
const site = "https://www.skillleaderboard.com";
const limits = { maxRequestBodySize: 16_384 };

const inputSchema = z.object({
  q: z.string().max(200).optional().describe("Search terms such as 'code review'. Spaces, hyphens and underscores match alike. Omit to browse."),
  format: z.enum(["full", "compact"]).default("full").describe("Use compact with limit 5 for a concise preview. Full preserves all metadata."),
  limit: z.number().int().min(1).max(100).default(25).describe("Results per page. Use a small limit for previews."),
  offset: z.number().int().min(0).max(10000).default(0).describe("Number of matching results to skip."),
});

const tools = {
  search_repositories: "Find agent skill repositories by name, description or category. Returns leaderboard rank, stars, recent changes and compatible agents in rank order.",
  search_skills: "Find individual agent skills by name, repository or file path. Exact skill names rank first. Returns the repository, skill name, path and upstream GitHub URL, without file contents.",
};

export type SearchParams = { q: string; limit: number; offset: number };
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

function compact(name: keyof Catalog, page: SearchPage) {
  const data = page.data.map(row => {
    const { repo, rank, category, stars, stars7d, description, compatibleAgents, name: skill, url } = row as Record<string, unknown>;
    return name === "search_repositories"
      ? { repo, rank, category, stars, stars7d, description, compatibleAgents }
      : { repo, name: skill, url };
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
      inputSchema,
      outputSchema,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    }, async ({ q, limit, offset, format }) => {
      try {
        const page = await catalog[name]({ q: q?.trim() ?? "", limit, offset });
        const result = format === "compact" ? compact(name, page) : page;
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
