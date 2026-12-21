import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { publicCatalog } from "./api.ts";
import { createServer } from "./server.ts";

serveStdio(() => createServer(publicCatalog), { maxSubscriptions: 0 });
