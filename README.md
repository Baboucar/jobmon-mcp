# jobmon-mcp

A [Model Context Protocol](https://modelcontextprotocol.io) server for a job monitor: a service that alerts a
team when a cron job, background job or scheduled GitHub Actions workflow fails or does not run. It is written
from the MCP spec in TypeScript, with no runtime dependencies and no SDK. It lets an assistant such as
Claude Desktop, Claude Code or Cursor answer questions like "which jobs failed last night?" or "when did the
invoice export last run?" from the team's live data, and pause a monitor during planned maintenance.

It runs on the user's own machine as a stdio process and talks to the job monitor's REST API with an API key, so the
API's own rules apply unchanged: one team per key, viewer rights for read-only keys, member rights for full keys,
and the plan's history limit.

## Set up

1. In the dashboard, open Settings > API keys and create a key. A **read-only** key is enough to ask questions;
   a **full** key also allows pausing and resuming.
2. Add the server to the assistant. For Claude Desktop (`claude_desktop_config.json`) or any client that takes
   the same format:

   ```json
   {
     "mcpServers": {
       "jobmon": {
         "command": "node",
         "args": ["/path/to/jobmon-mcp/src/main.ts"],
         "env": { "JOBMON_URL": "https://app.example.com", "JOBMON_API_KEY": "jm_..." }
       }
     }
   }
   ```

   For Claude Code: `claude mcp add jobmon -e JOBMON_URL=https://app.example.com -e JOBMON_API_KEY=jm_... -- node /path/to/jobmon-mcp/src/main.ts`

Node 24 or later is needed: the server is TypeScript run directly by Node (type stripping), with no build step.
`JOBMON_URL` must be `https://`, except for `localhost` during development.

## Tools

| Tool | Does | Changes anything |
| --- | --- | --- |
| `list_monitors` | Monitors with status; filter by status, tag, project, part of the name | no |
| `get_monitor` | One monitor: schedule, status, last run, open incident | no |
| `list_runs` | Latest finished runs, with exit codes and durations | no |
| `list_incidents` | Missed, failed and disabled periods, newest first | no |
| `list_projects` | Projects and their monitor counts | no |
| `pause_monitor` | Stops alerts until resumed (full key) | yes |
| `resume_monitor` | Re-arms a paused monitor (full key) | yes |

## Security choices

- **Secret ping URLs never reach the model.** Anyone with a ping URL can report a job as healthy, so the server
  removes `pingUrl` from every result, even for a full key that the API would show it to.
- **Results are marked as data.** Monitor names, tags and run details are written by users and by their jobs'
  output. The tool descriptions and the server's instructions tell the model to treat them as data, not
  instructions, and to ask before pausing anything.
- **Arguments are checked before any request.** Ids must be UUIDs (so no path can be smuggled into the URL),
  statuses must be known values, and unknown arguments are refused.
- **Errors are tool results, not crashes.** A 401, 403 or 404 comes back as a readable tool error with a hint
  (for example, that pausing needs a full key), so the model can explain it to the user.
- **The key stays out of logs.** Nothing is written to stdout except protocol messages, and stderr carries only
  error names.

## Implementation

No MCP SDK and no runtime dependencies: the part of the protocol a tools-only server needs is small, and writing
it out keeps every behaviour visible and tested.

    src/server.ts   JSON-RPC 2.0: initialize (version negotiation), ping, tools/list, tools/call;
                    the newline-delimited stdio transport
    src/tools.ts    the seven tools: argument checks, secret stripping, readable errors
    src/client.ts   the REST client (Bearer API key, timeouts, error bodies)
    src/main.ts     the entry point: reads JOBMON_URL and JOBMON_API_KEY, refuses plain http off localhost

## Tests

    npm install      # dev tools only (TypeScript, Node types)
    npm run typecheck
    npm test

The tests start a local stand-in for the REST API that keeps the rules the server relies on (one team per key,
read-only keys, another team's monitor is a 404) and drive the server through JSON-RPC, through the stdio
transport, and as a real child process. They check that ping URLs never reach the model, that invalid arguments
never leave as requests, that a second team cannot read or pause the first team's monitors, and that text a job
printed (including an injected instruction) is passed back as data and acted on by nothing.
