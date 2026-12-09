import { posix, win32 } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mcpCommand, mcpLocation } from './mcp-command.js';

describe('claude mcp add command (Settings → Claude / MCP)', () => {
  it('points at the installed exe and resources\\mcp\\mcp.mjs on Windows', () => {
    const location = mcpLocation({
      execPath: 'C:\\Users\\Ana Lee\\AppData\\Local\\Programs\\taskboard\\TaskBoard.exe',
      resourcesPath: 'C:\\Users\\Ana Lee\\AppData\\Local\\Programs\\taskboard\\resources',
      join: win32.join,
    });
    expect(mcpCommand(location)).toEqual({
      state: 'ready',
      command:
        'claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- ' +
        '"C:\\Users\\Ana Lee\\AppData\\Local\\Programs\\taskboard\\TaskBoard.exe" ' +
        '"C:\\Users\\Ana Lee\\AppData\\Local\\Programs\\taskboard\\resources\\mcp\\mcp.mjs"',
    });
  });

  it('points at /opt/TaskBoard for a .deb install', () => {
    const location = mcpLocation({
      execPath: '/opt/TaskBoard/taskboard',
      resourcesPath: '/opt/TaskBoard/resources',
      join: posix.join,
    });
    expect(mcpCommand(location).command).toBe(
      'claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- "/opt/TaskBoard/taskboard" "/opt/TaskBoard/resources/mcp/mcp.mjs"',
    );
  });

  it('gives no command for an AppImage (its files are mounted at a new path on every run)', () => {
    const location = mcpLocation({
      execPath: '/tmp/.mount_taskbXYZ/taskboard',
      resourcesPath: '/tmp/.mount_taskbXYZ/resources',
      appImage: '/home/ana/Applications/TaskBoard.AppImage',
      join: posix.join,
    });
    expect(mcpCommand(location)).toEqual({ state: 'appimage', command: '' });
  });

  it('gives no command without an installed app (dev runs)', () => {
    expect(mcpCommand(undefined)).toEqual({ state: 'dev', command: '' });
  });
});
