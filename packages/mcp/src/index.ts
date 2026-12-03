#!/usr/bin/env node
// Entry point started by Claude Code over stdio. stdout carries the MCP protocol, so log only to stderr.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { IN_MEMORY, createServices } from '@taskboard/core';
import { dirname, join } from 'node:path';
import { createTaskBoardServer } from './server.js';

const board = createServices(process.env.TASKBOARD_DB_PATH || undefined);
// The desktop app keeps settings.json next to the database; the saved task sort is read from it.
const settingsPath = board.dbPath === IN_MEMORY ? undefined : join(dirname(board.dbPath), 'settings.json');
const server = createTaskBoardServer(board, undefined, { settingsPath });

const shutdown = () => {
  board.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.stdin.on('close', shutdown);

await server.connect(new StdioServerTransport());
console.error(`[taskboard] MCP server ready (db: ${board.dbPath})`);
