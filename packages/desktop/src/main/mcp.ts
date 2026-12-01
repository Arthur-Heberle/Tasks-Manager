/**
 * The MCP server (Claude Code and other agents) shipped inside the installed app. It runs as plain
 * Node with the app's own executable:
 *   ELECTRON_RUN_AS_NODE=1 TaskBoard.exe <resources>\app.asar\out\main\mcp.js
 * It is the same server as `packages/mcp` (stdio, same tools, same database), bundled at build time.
 */
import '@taskboard/mcp';
