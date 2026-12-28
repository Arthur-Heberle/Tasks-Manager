// Checks the MCP server of a packaged build (run after `npm run dist:desktop` / `dist:desktop:linux`):
// 1. resources/mcp/mcp.mjs starts with the app's own executable (ELECTRON_RUN_AS_NODE) and answers MCP calls.
// 2. Windows: while it runs, every file of the app can still be renamed. The NSIS updater renames each file of the
//    install folder and gives up on the first failure ("Failed to uninstall old application files"), so a running
//    MCP server (Claude Code keeps one per session) must not lock anything, e.g. app.asar.
// The first check runs a copy outside the repo: from inside it, Node would find a missing package in the repo's own
// node_modules, and the check would pass for a server that crashes once installed (1.8.0).
// Usage: npm run check:mcp [-- <unpacked dir>]   (default: packages/desktop/release/win-unpacked or linux-unpacked)
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { cpSync, existsSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const IS_WINDOWS = process.platform === 'win32';
const dir = resolve(process.argv[2] ?? `packages/desktop/release/${IS_WINDOWS ? 'win' : 'linux'}-unpacked`);
const exe = join(dir, IS_WINDOWS ? 'TaskBoard.exe' : 'taskboard');
const entry = join(dir, 'resources', 'mcp', 'mcp.mjs');
const fail = (msg) => {
  console.error(`check-mcp: ${msg}`);
  process.exitCode = 1;
};

for (const f of [exe, entry]) if (!existsSync(f)) throw new Error(`check-mcp: missing ${f}`);

function* files(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) yield* files(p);
    else yield p;
  }
}

const dataDir = mkdtempSync(join(tmpdir(), 'taskboard-check-mcp-'));
const start = async (script) => {
  const client = new Client({ name: 'taskboard-check-mcp', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: exe,
      args: [script],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', TASKBOARD_DB_PATH: join(dataDir, 'tasks.db') },
      stderr: 'inherit',
    }),
  );
  return client;
};
let client;
try {
  const copy = join(dataDir, 'mcp');
  cpSync(join(dir, 'resources', 'mcp'), copy, { recursive: true });
  client = await start(join(copy, 'mcp.mjs'));
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name);
  for (const t of ['list_tasks', 'create_task', 'update_task', 'complete_task']) {
    if (!names.includes(t)) fail(`tool ${t} is missing (got ${names.join(', ')})`);
  }
  const res = await client.callTool({ name: 'list_tasks', arguments: {} });
  if (res.isError) fail(`list_tasks failed: ${JSON.stringify(res.content)}`);
  console.log(`check-mcp: server OK (${names.length} tools, list_tasks works)`);

  if (IS_WINDOWS) {
    await client.close();
    client = await start(entry);
    await client.callTool({ name: 'list_tasks', arguments: {} });
    let count = 0;
    for (const f of [...files(dir)]) {
      try {
        renameSync(f, `${f}.chk`);
        renameSync(`${f}.chk`, f);
        count++;
      } catch (err) {
        fail(`locked while the MCP server runs: ${f} (${err.code ?? err.message})`);
      }
    }
    console.log(`check-mcp: ${count} files renamable while the server runs`);
  }
} finally {
  await client?.close();
  rmSync(dataDir, { recursive: true, force: true });
}
