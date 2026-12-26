import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createHttpHandler, VERSION } from "../src/server.ts";
import { publicCatalog } from "../src/api.ts";

export async function contract() {
  const handle = createHttpHandler(publicCatalog);
  const response = await handle(new Request("https://www.skillleaderboard.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  }));
  const { result } = await response.json();
  if (!result?.tools?.length) throw new Error("Missing tool definitions");
  return { version: VERSION, sha256: createHash("sha256").update(JSON.stringify(result.tools)).digest("hex") };
}

export function checkVersion(previous: { version: string, sha256?: string }, current: { version: string, sha256: string }) {
  const parts = (v: string) => {
    if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v)) throw Error("Use a numeric major.minor.patch release");
    return v.split(".").map(Number);
  };
  const old = parts(previous.version);
  const delta = parts(current.version).map((part, i) => part - old[i]).find(n => n !== 0) ?? 0;
  if (delta < 0 || (delta === 0 && previous.sha256 !== current.sha256)) {
    throw Error("MCP tools changed. Increase the server, package and Registry version before updating the contract.");
  }
}

if (process.argv.includes("--record-contract")) {
  const current = await contract();
  const previous = JSON.parse(readFileSync("tool-contract.json", "utf8"));
  checkVersion(previous, current);
  writeFileSync("tool-contract.json", JSON.stringify(current, null, 2) + "\n");
}
