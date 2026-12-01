#!/usr/bin/env node
// Entry point started by Claude Code over stdio. stdout carries the MCP protocol, so log only to stderr.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServices } from '@taskboard/core';
import { createTaskBoardServer } from './server.js';

const board = createServices(process.env.TASKBOARD_DB_PATH || undefined);
const server = createTaskBoardServer(board);

const shutdown = () => {
  board.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.stdin.on('close', shutdown);

await server.connect(new StdioServerTransport());
console.error(`[taskboard] MCP server ready (db: ${board.dbPath})`);
