import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';

// Entries: main (the app) + mcp (the MCP server run with ELECTRON_RUN_AS_NODE), the preload, and two renderer
// pages (main window, widget). Only `dependencies` (better-sqlite3, koffi: native) stay external; workspace
// packages and everything else are bundled, so the installer doesn't need the monorepo's node_modules layout.
export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/main/index.ts'),
          mcp: resolve(import.meta.dirname, 'src/main/mcp.ts'),
        },
      },
    },
  },
  preload: {
    // Sandboxed preloads must be CommonJS.
    build: { rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } },
  },
  renderer: {
    plugins: [react()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/renderer/index.html'),
          widget: resolve(import.meta.dirname, 'src/renderer/widget.html'),
        },
      },
    },
  },
});
