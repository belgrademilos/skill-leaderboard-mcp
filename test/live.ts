import assert from "node:assert/strict";
import test from "node:test";
import { discoveryPage } from "../src/server.ts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("all five stdio tools use the public API", async () => {
  const client = new Client({ name: "live-test", version: "1.0.0" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", "src/stdio.ts"] });
  try {
    await client.connect(transport);
    for (const name of ["search_repositories", "search_skills"]) {
      const result = await client.callTool({ name, arguments: { limit: 1 } });
      assert.ok(!result.isError);
      assert.ok(Array.isArray(result.content));
      const first = result.content[0];
      assert.equal(first.type, "text");
      const page = JSON.parse(first.text);
      assert.deepEqual(result.structuredContent, page);
      assert.equal(page.data.length, 1);
      assert.ok(page.total && page.snapshotDate && page.data[0].repo);
      assert.ok(page.data[0].pageUrl);
      if (name === "search_skills") {
        assert.ok(page.data[0].id);
        assert.match(page.data[0].url, /^https:\/\/github\.com\//);
        assert.equal(page.data[0].content, undefined);
      }
    }
    const run = async (name: string, args: object) => {
      const result = await client.callTool({ name, arguments: { ...args } });
      assert.ok(!result.isError);
      const { data } = discoveryPage.parse(result.structuredContent);
      assert.ok(data.every(r => r.id && r.pageUrl.startsWith("https://www.skillleaderboard.com/skill/")));
      return data;
    };
    const recs = await run("recommend_skills", { task: "code review", limit: 2, format: "compact" });
    assert.equal(recs.length, 2);
    const ids = recs.map(r => r.id);
    assert.deepEqual((await run("compare_skills", { ids })).map(r => r.id), ids);
    assert.equal((await run("get_skill", { id: ids[0] }))[0].id, ids[0]);
  } finally {
    await client.close();
  }
});
