/**
 * The MCP server (Claude Code and other agents) shipped inside the installed app. It runs as plain
 * Node with the app's own executable:
 *   ELECTRON_RUN_AS_NODE=1 TaskBoard.exe <resources>\mcp\mcp.mjs
 * It lives outside app.asar (electron.vite.mcp.config.ts): agents keep it running, and a process that loaded
 * anything from app.asar keeps that file locked, which makes Windows updates fail.
 * It is the same server as `packages/mcp` (stdio, same tools, same database), bundled at build time.
 */
import '@taskboard/mcp';
