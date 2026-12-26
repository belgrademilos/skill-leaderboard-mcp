import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkVersion, contract } from "./contract.ts";

test("the advertised tools match the versioned release contract", async () => {
  const current = await contract();
  assert.deepEqual(current, JSON.parse(readFileSync("tool-contract.json", "utf8")),
    "Tool definitions changed. Bump the release, then run npm run contract:record.");
  const base = process.env.MCP_BASE_SHA;
  if (base) {
    if (!/^[a-f0-9]{40}$/.test(base)) throw Error("Invalid base revision");
    const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" });
    const file = git("ls-tree", "--name-only", base, "tool-contract.json").trim() || "server.json";
    checkVersion(JSON.parse(git("show", base + ":" + file)), current);
  }
});

test("a regenerated fingerprint cannot mask an unversioned change or downgrade", () => {
  const previous = { version: "1.5.0", sha256: "first" };
  checkVersion(previous, previous);
  assert.throws(() => checkVersion(previous, { version: "1.5.0", sha256: "edited" }));
  assert.throws(() => checkVersion(previous, { version: "1.4.99", sha256: "edited" }));
  checkVersion(previous, { version: "1.10.0", sha256: "edited" });
});
