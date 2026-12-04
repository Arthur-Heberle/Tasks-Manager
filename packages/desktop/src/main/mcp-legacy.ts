/**
 * Old MCP entry (`<resources>\app.asar\out\main\mcp.js`, used up to 1.5.0). The server moved out of app.asar to
 * `<resources>\mcp\mcp.mjs`: a server running from inside app.asar keeps it locked and Windows updates fail.
 * This stub only tells old registrations where the server is now, then exits so the lock is released at once.
 */
import { join } from 'node:path';

const newPath = join(import.meta.dirname, '..', '..', '..', 'mcp', 'mcp.mjs');
console.error(
  [
    '[taskboard] The TaskBoard MCP server has moved. Register it again with the new path:',
    `  ${newPath}`,
    'Claude Code:',
    '  claude mcp remove --scope user taskboard',
    `  claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- "${process.execPath}" "${newPath}"`,
  ].join('\n'),
);
process.exit(1);
