import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { Client as LegacyClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createHttpHandler, VERSION, type Catalog, type SearchParams } from "../src/server.ts";
import { publicCatalog } from "../src/api.ts";

const url = "https://www.skillleaderboard.com/mcp";
const names = ["search_repositories", "search_skills"];
const toolNames = [...names, "recommend_skills", "compare_skills", "get_skill"];
const identity = { name: "test", version: "1.0.0" };
const sample = async ({ q, limit, offset }: SearchParams) => ({
  snapshotDate: "2026-01-01", total: 1, limit, offset, data: [{ repo: "one/repo", pageUrl: "https://example.org/one", q }],
});
const catalog: Catalog = {
  search_repositories: sample, search_skills: sample,
  discover: async params => {
    const ids = "ids" in params ? params.ids : "id" in params ? [params.id] : ["a","b"];
    return {
      snapshotDate: "2026-01-01", scope: "fixture", missing: ids.filter(id => id === "missing"),
      data: ids.filter(id => id !== "missing").map(id => ({ id, repo: "one/repo", pageUrl: "https://example.org/" + id })),
    };
  },
};
const handle = createHttpHandler(catalog);

function post(method: string, params: object = {}, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

test("release and Registry metadata match the server", () => {
  const manifest = JSON.parse(readFileSync("server.json", "utf8"));
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.version, VERSION);
  assert.equal(manifest.version, VERSION);
  assert.equal(manifest.name, "com.skillleaderboard.www/skill-leaderboard");
  assert.deepEqual(manifest.remotes, [{ type: "streamable-http", url }]);
  assert.equal(pkg.repository.url, "git+" + manifest.repository.url + ".git");
});

test("tools/list describes every tool and every top-level input, including arrays", async () => {
  const { result } = await (await handle(post("tools/list"))).json();
  const missing: string[] = [];
  for (const tool of result.tools) {
    if (!tool.description?.trim()) missing.push(tool.name);
    const properties: Record<string, { description?: string }> = tool.inputSchema.properties ?? {};
    for (const [key, input] of Object.entries(properties)) {
      if (!input.description?.trim()) missing.push(`${tool.name}.${key}`);
    }
  }
  assert.deepEqual(missing, [], "Missing descriptions in the published tool list");
});

test("initialize is stateless and tool calls return a JSON page", async () => {
  const res = await handle(post("initialize", {
    protocolVersion: "2025-06-18", capabilities: {}, clientInfo: identity,
  }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("mcp-session-id"), null);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal((await res.json()).result.serverInfo.version, VERSION);
  const list = await (await handle(post("tools/list"))).json();
  assert.deepEqual(list.result.tools.map((tool: { name: string }) => tool.name), toolNames);
  for (const name of names) {
    const call = await handle(post("tools/call", { name, arguments: { q: "  design  " } }));
    const result = (await call.json()).result;
    assert.deepEqual(JSON.parse(result.content[0].text), await sample({ q: "design", limit: 25, offset: 0 }));
  }
});

test("server/discover works without a legacy handshake", async () => {
  const client = new Client(identity, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  const methods: (string | null)[] = [];
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    fetch: async (target, init) => {
      const request = new Request(target, init);
      methods.push(request.headers.get("mcp-method"));
      return handle(request);
    },
  });
  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion()?.version, VERSION);
    const { tools } = await client.listTools();
    assert.deepEqual(methods, ["server/discover", "tools/list"]);
    assert.deepEqual(tools.map(t => t.name), toolNames);
    assert.ok(tools.every(t => t.annotations?.readOnlyHint && t.annotations.destructiveHint === false));
    for (const name of names) {
      const result = await client.callTool({ name, arguments: { limit: 3, offset: 2 } });
      assert.ok(!result.isError);
      const first = result.content[0];
      assert.equal(first.type, "text");
      assert.deepEqual(result.structuredContent, JSON.parse(first.text));
      assert.deepEqual(JSON.parse(first.text), await sample({ q: "", limit: 3, offset: 2 }));
    }
  } finally {
    await client.close();
  }
});

test("rejects bad origins, non-JSON, oversized and out-of-range input", async () => {
  assert.equal((await handle(new Request(url))).status, 405);
  for (const origin of ["null", "https://example.com", "https://www.skillleaderboard.com.example.org"]) {
    assert.equal((await handle(post("tools/list", {}, { origin }))).status, 403);
  }
  assert.equal((await handle(post("tools/list", {}, { origin: new URL(url).origin }))).status, 200);
  assert.equal((await handle(post("tools/list", {}, { "content-type": "text/plain" }))).status, 415);
  assert.equal((await handle(post("tools/list", { extra: "x".repeat(17000) }))).status, 413);
  for (const args of [{ limit: 0 }, { limit: 101 }, { offset: 10001 }, { q: "a".repeat(201) }]) {
    const response = await handle(post("tools/call", { name: names[0], arguments: args }));
    assert.equal((await response.json()).result.isError, true);
  }
});

test("backend failures return a generic tool error", async () => {
  const broken = createHttpHandler({ ...catalog, search_skills: async () => { throw Error("internal details"); } });
  const result = (await (await broken(post("tools/call", { name: names[1], arguments: {} }))).json()).result;
  assert.equal(result.isError, true);
  assert.doesNotMatch(result.content[0].text, /internal details/);
});

test("public adapter encodes the query and restricts the destination", async t => {
  const params = { q: "x&limit=99", limit: 1, offset: 2 };
  const page = await sample(params);
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (target: URL, init: RequestInit) => {
    calls.push(target.href);
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    return Response.json(page);
  });
  assert.deepEqual(await publicCatalog.search_skills(params), page);
  assert.deepEqual(await publicCatalog.search_repositories(params), page);
  assert.deepEqual(calls, ["skills", "repositories"].map(resource =>
    "https://www.skillleaderboard.com/api/v1/" + resource + "?q=x%26limit%3D99&limit=1&offset=2"));
});

test("local stdio client lists the same five tools offline", async () => {
  const client = new LegacyClient(identity);
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", "src/stdio.ts"] });
  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion()?.version, VERSION);
    assert.deepEqual((await client.listTools()).tools.map(tool => tool.name), toolNames);
  } finally {
    await client.close();
  }
});

test("compact pages preserve totals and links, and omit unrelated metadata", async () => {
  const row = { repo: "org/skills", pageUrl: "https://example.org/example", id: "id", name: "pdf", rank: 1, category: "Tools", stars: 20,
    stars7d: 2, description: "Read PDFs", compatibleAgents: ["Codex"], path: "pdf/SKILL.md",
    url: "https://github.com/org/skills/blob/HEAD/pdf/SKILL.md", summary: "Long summary" };
  const search = async (params: SearchParams) => ({ ...await sample(params), data: [row] });
  const handler = createHttpHandler({ ...catalog, search_repositories: search, search_skills: search });
  const list = await (await handler(post("tools/list"))).json();
  assert.ok(list.result.tools.every((tool: { outputSchema?: object }) => tool.outputSchema));
  for (const name of names) {
    const args = { format: "compact", limit: 5 };
    const { result } = await (await handler(post("tools/call", { name, arguments: args }))).json();
    const page = JSON.parse(result.content[0].text);
    assert.deepEqual(page, result.structuredContent);
    assert.equal(page.limit, 5);
    assert.equal(page.total, 1);
    assert.deepEqual(Object.keys(page.data[0]), name === "search_skills" ? ["repo", "pageUrl", "id", "name", "url"]
      : ["repo", "pageUrl", "rank", "category", "stars", "stars7d", "description", "compatibleAgents"]);
    const invalid = await (await handler(post("tools/call", { name, arguments: { format: "invalid" } }))).json();
    assert.equal(invalid.result.isError, true);
  }
});

test("discovery filters reach both adapters and reject unsupported values", async t => {
  const filters = { agent: "Codex", repo: "org/skills", category: "Code Quality", sort: "trending" as const };
  const args = { ...filters, maxTokens: 2000, details: true, format: "compact" };
  const search = async (params: SearchParams) => ({
    ...await sample(params), data: [{ repo: "org/skills", pageUrl: "https://example.org/example", id: "id", name: "review", url: "https://github.com/org/skills",
      description: "Review code", tokenCount: 631, delta7dPct: 23, stars7d: 12 }],
  });
  const handler = createHttpHandler({ ...catalog, search_skills: search, search_repositories: search });
  const result = await (await handler(post("tools/call", { name: "search_skills", arguments: args }))).json();
  assert.equal(result.result.structuredContent.data[0].tokenCount, 631);
  assert.equal(result.result.structuredContent.data[0].description, "Review code");
  for (const invalid of [{ sort: "unknown" }, { agent: "  " }, { maxTokens: 0 }, { maxTokens: 524289 }, { details: "true" }]) {
    const response = await handler(post("tools/call", { name: "search_skills", arguments: invalid }));
    assert.equal((await response.json()).result.isError, true);
  }
  const invalid = await handler(post("tools/call", { name: "search_repositories", arguments: args }));
  assert.equal((await invalid.json()).result.isError, true);
  const params = { ...filters, q: "code review", limit: 5, offset: 1, maxTokens: 2000, details: true };
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.origin, "https://www.skillleaderboard.com");
    assert.deepEqual(Object.fromEntries(url.searchParams), Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])));
    return Response.json(await search(params));
  });
  await publicCatalog.search_skills(params);
});

test("discovery uses exact IDs, preserves order and reports missing skills", async () => {
  const call = async (name: string, args: object) =>
    (await (await handle(post("tools/call", { name, arguments: args }))).json()).result;
  const recs = await call("recommend_skills", { task: "Review a change", agent: "Codex", format: "compact" });
  assert.equal(recs.isError, false);
  assert.deepEqual(recs.structuredContent, JSON.parse(recs.content[0].text));
  const ids = recs.structuredContent.data.map((r: {id: string}) => r.id).reverse();
  const compared = await call("compare_skills", { ids, format: "compact" });
  assert.deepEqual(compared.structuredContent.data.map((r: {id: string}) => r.id), ["b", "a"]);
  const detail = await call("get_skill", { id: ids[0] });
  assert.deepEqual(detail.structuredContent.data[0], compared.structuredContent.data[0]);
  const partial = await call("compare_skills", { ids: ["a", "missing"] });
  assert.equal(partial.isError, true);
  assert.deepEqual(partial.structuredContent.missing, ["missing"]);
  for (const ids of [[], ["x"], ["x","x"], ["a","b","c","d","e","f"]])
    assert.equal((await call("compare_skills", { ids })).isError, true);
  for (const args of [{ task: " " }, { task: "a", limit: 11 }, { task: "test", url: "x" }])
    assert.equal((await call("recommend_skills", args)).isError, true);
  assert.equal((await call("get_skill", { id: "" })).isError, true);
});

test("stdio adapter uses fixed endpoints, repeated encoded IDs and validates missing results", async t => {
  const calls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (target: URL, init: RequestInit) => {
    assert.equal(target.origin, "https://www.skillleaderboard.com");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    calls.push(target);
    if (target.pathname.endsWith("/skill"))
      return Response.json(await catalog.discover({ id: "missing" }), { status: 404 });
    return Response.json(await catalog.discover({ ids: ["a","b"] }));
  });
  const ids = ["repo:a&agent=test", "repo:b#part"];
  await publicCatalog.discover({ ids, format: "compact", agent: "Codex" });
  await publicCatalog.discover({ task: "write & review", format: "compact", limit: 3 });
  const detail = await publicCatalog.discover({ id: "missing" });
  assert.deepEqual(calls.map(url => url.pathname), ["/api/v1/compare", "/api/v1/recommendations", "/api/v1/skill"]);
  assert.deepEqual(calls[0].searchParams.getAll("ids"), ids);
  assert.equal(calls[0].searchParams.get("agent"), "Codex");
  assert.equal(calls[0].searchParams.get("format"), "compact");
  assert.deepEqual(Object.fromEntries(calls[1].searchParams), { task: "write & review", limit: "3", format: "compact" });
  assert.deepEqual(detail.missing, ["missing"]);
});
