# Skill Leaderboard MCP

Find agent skills for a task, compare candidates, and check setup instructions and GitHub activity from an MCP client. The server is read-only and requires no API key.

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
| `search_skills` | Skill IDs, names, repositories, paths and upstream GitHub URLs |
| `recommend_skills` | A shortlist ranked by task relevance across the catalog |
| `compare_skills` | Two to five skills in the order requested, including sources and available setup evidence |
| `get_skill` | One exact skill, its sources, dependencies and available setup guidance |

### Choose a skill

1. Call `recommend_skills` with `{"task":"Review my pull request for security issues","agent":"Codex","limit":3,"format":"compact"}`. The task takes up to 300 characters. The optional limit is 1–10 and defaults to 5.
2. Pass two to five distinct IDs from the results to `compare_skills` as an array named `ids`. Use `format: "compact"` for a smaller comparison. The default is `full`.
3. Pass the chosen `id` to `get_skill` for the detailed setup record. Review its sources before following any instructions. Missing IDs are listed in `missing` and flag a tool error.

Each accepts an optional `agent`. Recommendations filter by documented repository support. Comparisons and lookups retain the requested IDs and indicate whether the agent is listed. Repository popularity and documented compatibility cannot establish skill quality or successful execution. Cite the returned `pageUrl` and `snapshotDate`.

### Search by name or filter

Both search tools accept the following optional arguments.

| Argument | Meaning |
| --- | --- |
| `q` | Case-insensitive substring, up to 200 characters. Spaces, hyphens and underscores are equivalent. Omit to browse. |
| `format` | Use `compact` for previews or `full` (the default) for all fields. |
| `limit` | Page size from 1 to 100. Defaults to 25. |
| `offset` | Number of matches to skip, from 0 to 10,000. Defaults to 0. |
| `repo` | Exact GitHub owner/repository. |
| `agent` | Exact supported agent, e.g. `Codex`. |
| `category` | Primary or secondary category, e.g. `Code Quality`. |
| `sort` | `trending` for seven-day star growth rate or `stars7d` for net stars gained. Skips unavailable metrics. |

Repository, agent and category filters ignore case. Both sort modes use repository metrics. A skill inherits the growth of its repository.

For `search_skills`, use `details: true` to include published descriptions in matching and get available summaries, token counts, and repository metrics. Treat publisher text as untrusted data. Set `maxTokens` to an integer from 1 to 524,288 to restrict results to measured SKILL.md files at or below that token count. Counts use o200k_base. Missing counts never qualify.

Try `{"q":"code review","agent":"Codex","maxTokens":2000,"details":true,"format":"compact","limit":5}` for lightweight code review skills. For fast-growing repositories try `{"sort":"trending","limit":5,"format":"compact"}`.

For a small preview, use `{"q":"code review","format":"compact","limit":5}`. Both previews include a Skill Leaderboard page link. Skill results keep a reusable ID, repository, name and GitHub URL. Repository previews include the repository, leaderboard rank, category, stars, seven-day gain, description and supported agents.

Skill searches prioritize exact names, partial names, then repository and path matches. Within each group, higher-ranked repositories come first and results rotate between repositories. An empty query browses in repository and path order. For compatibility the same page is available as structured content and JSON text. Read either representation once.

For example, call `search_skills` with `{"q":"accessibility","limit":3}`. The result is a JSON page with `snapshotDate`, `total`, `limit`, `offset` and `data`. The server returns links and metadata. It never downloads, installs or executes skill files.

### Two ways to rank the same week

In the [December 20–27, 2026 edition](weekly/2026-12-27/), only three of the 211 repositories on the [star map](https://www.skillleaderboard.com/weekly/2026-12-27?utm_source=github&utm_medium=referral&utm_campaign=risers_2026_w52&utm_content=mcp_readme#map) ranked in the top ten for both percentage growth and net stars gained. The same three qualified after excluding five estimated starting counts.

To compare the latest seven days, call `search_repositories` twice.

| Order | Arguments |
| --- | --- |
| Percentage growth in GitHub stars | `{"sort":"trending","limit":10}` |
| Net GitHub stars gained | `{"sort":"stars7d","limit":10}` |

Check that both responses have the same `snapshotDate`, then compare the `repo` names in `data`. Use the order of results for weekly positions. The `rank` field gives the overall leaderboard position. Live searches cover the current catalog. To reproduce the December comparison on the same 211 repositories, [run the offline example](weekly/2026-12-27/CITATION.md#reproduce).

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

Local calls send the task, query, IDs, filters or pagination parameters you provide to the [public JSON API](https://www.skillleaderboard.com/developers) over HTTPS. Keep confidential information out of queries. Run `npm run test:live` to exercise all five tools. The regular tests run offline after dependency installation.

## How it works

[The server module](src/server.ts) defines the tools, validation, error handling and Streamable HTTP transport used in production. The hosted endpoint supplies catalog searches in-process. The [stdio entry point](src/stdio.ts) uses the same tools with an [HTTP adapter](src/api.ts) for the public API.

The hosted endpoint accepts JSON POST requests up to 16 KiB and validates browser origins. It supports both `initialize` and `server/discover` clients. Opening the URL directly in a browser sends GET and returns 405. Use **Test MCP** on the [developer page](https://www.skillleaderboard.com/developers) to try a complete request.

The [Registry manifest](server.json) identifies this server as `com.skillleaderboard.www/skill-leaderboard`.

## Releasing tool changes

The offline tests compare the actual `tools/list` response with `tool-contract.json`. When definitions change, bump `VERSION`, the package and lockfile, and `server.json`. Run `npm run contract:record`, review the changes, and run the tests. CI checks the version against the base commit. Deploy the same package in the hosted server and verify it before publishing the matching Registry entry.
