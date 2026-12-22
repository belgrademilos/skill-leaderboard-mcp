import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("local stdio searches the live public API", async () => {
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
      if (name === "search_skills") {
        assert.match(page.data[0].url, /^https:\/\/github\.com\//);
        assert.equal(page.data[0].content, undefined);
      }
    }
  } finally {
    await client.close();
  }
});
