import { join } from 'node:path';
import type { McpCommand } from '../shared/api.js';

/** Where the installed app's MCP server is, for Settings' `claude mcp add` command. */
export type McpLocation =
  /** The executable and the bundled `<resources>/mcp/mcp.mjs` (outside app.asar). */
  | { kind: 'installed'; exe: string; script: string }
  /** An AppImage is mounted at a new path on every run: there is no stable path to register. */
  | { kind: 'appimage' };

export function mcpLocation(opts: {
  execPath: string;
  resourcesPath: string;
  /** `$APPIMAGE`, set when running as an AppImage. */
  appImage?: string;
  join?: (...parts: string[]) => string;
}): McpLocation {
  if (opts.appImage) return { kind: 'appimage' };
  const joinPath = opts.join ?? join;
  return { kind: 'installed', exe: opts.execPath, script: joinPath(opts.resourcesPath, 'mcp', 'mcp.mjs') };
}

/** The `claude mcp add` command that registers the installed app's MCP server in Claude Code. */
export function mcpCommand(location: McpLocation | undefined): McpCommand {
  if (!location) return { state: 'dev', command: '' };
  if (location.kind === 'appimage') return { state: 'appimage', command: '' };
  return {
    state: 'ready',
    command: `claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- "${location.exe}" "${location.script}"`,
  };
}
