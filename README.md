# Skill Leaderboard MCP

Search agent skills and the GitHub repositories that publish them from an MCP client. The server is read-only and requires no API key.

[Developer guide](https://www.skillleaderboard.com/developers) · [Official MCP Registry](https://registry.modelcontextprotocol.io/?q=skill-leaderboard) · [Health checks](https://mcptry.com/servers/com.skillleaderboard.www/skill-leaderboard)

## Connect to the hosted server

Choose Streamable HTTP and enter `https://www.skillleaderboard.com/mcp`. For clients that use an `mcpServers` configuration, add this entry.

```json
{
  "mcpServers": {
    "skill-leaderboard": {
      "url": "https://www.skillleaderboard.com/mcp"
    }
  }
}
```

For Codex, run `codex mcp add skill-leaderboard --url https://www.skillleaderboard.com/mcp`.

Try asking your assistant to “Find three accessibility skills and link to their SKILL.md files” or “Show the top five repositories matching design and their weekly star gains.”

## Tools

| Tool | Returns |
| --- | --- |
| `search_repositories` | Ranked repositories with metadata, stars, recent changes and supported agents |
| `search_skills` | Skill names, repositories, paths and upstream GitHub URLs |

Both accept the same optional arguments.

| Argument | Meaning |
| --- | --- |
| `q` | Case-insensitive substring, up to 200 characters. Omit to browse. |
| `limit` | Page size from 1 to 100. Defaults to 25. |
| `offset` | Number of matches to skip, from 0 to 10,000. Defaults to 0. |

For example, call `search_skills` with `{"q":"accessibility","limit":3}`. The result is a JSON page with `snapshotDate`, `total`, `limit`, `offset` and `data`. The server returns links and metadata. It never downloads, installs or executes skill files.

## Run locally over stdio

Use Node.js 22 or newer and npm.

```sh
git clone https://github.com/belgrademilos/skill-leaderboard-mcp.git
cd skill-leaderboard-mcp
npm ci
npm run typecheck
npm test
```

Configure a stdio client to launch the following command, replacing the directory with the absolute path of your checkout. The process waits for MCP messages on standard input.

```sh
npm --prefix /absolute/path/to/skill-leaderboard-mcp --silent start
```

Local searches send the query and pagination parameters to the [public JSON API](https://www.skillleaderboard.com/developers) over HTTPS. Keep confidential information out of queries. Run `npm run test:live` to exercise both tools with one result each. The regular tests run offline after dependency installation.

## How it works

[The server module](src/server.ts) defines the tools, validation, error handling and Streamable HTTP transport used in production. The hosted endpoint supplies catalog searches in-process. The [stdio entry point](src/stdio.ts) uses the same tools with an [HTTP adapter](src/api.ts) for the public API.

The hosted endpoint accepts JSON POST requests up to 16 KiB and validates browser origins. It supports both `initialize` and `server/discover` clients. Opening the URL directly in a browser sends GET and returns 405. Use **Test MCP** on the [developer page](https://www.skillleaderboard.com/developers) to try a complete request.

The [Registry manifest](server.json) identifies this server as `com.skillleaderboard.www/skill-leaderboard`.
