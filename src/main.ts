// Entry point: an MCP server that lets an AI assistant (Claude Desktop, Claude Code, Cursor ...) read a
// job monitor's monitors, runs and incidents through its REST API. Run it as a local stdio process:
//
//   JOBMON_URL=https://app.example.com JOBMON_API_KEY=jm_... node src/main.ts
//
// stdout carries the protocol; everything else goes to stderr.

import { createApiClient } from './client.ts';
import { createMcpServer, serveStdio } from './server.ts';
import { createTools } from './tools.ts';

const baseUrl = (process.env.JOBMON_URL ?? 'http://localhost:4000').trim();
const apiKey = (process.env.JOBMON_API_KEY ?? '').trim();

if (!apiKey.startsWith('jm_')) {
  process.stderr.write('JOBMON_API_KEY must be set to an API key (it starts with jm_). Create one under Settings > API keys.\n');
  process.exit(1);
}
try {
  const url = new URL(baseUrl);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    process.stderr.write('JOBMON_URL must be https:// (plain http is allowed only for localhost).\n');
    process.exit(1);
  }
} catch {
  process.stderr.write('JOBMON_URL is not a valid URL.\n');
  process.exit(1);
}

const server = createMcpServer(createTools(createApiClient({ baseUrl, apiKey })), {
  onError: (err) => process.stderr.write(`jobmon mcp: ${err instanceof Error ? err.name : 'error'} while handling a request\n`),
});
await serveStdio(server, process.stdin, process.stdout);
