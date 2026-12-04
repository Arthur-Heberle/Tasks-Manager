import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { builtinModules, createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

// The MCP server, built on its own into out/mcp and shipped OUTSIDE app.asar (electron-builder extraResources →
// resources/mcp/mcp.mjs). Claude Code keeps it running; if it loaded anything from app.asar, Electron would keep
// app.asar open and Windows updates would fail ("Failed to uninstall old application files"). So everything is
// bundled except better-sqlite3, which is copied next to the bundle (its JS + the one native prebuild).
// Run with: electron-vite build -c electron.vite.mcp.config.ts

const OUT_DIR = resolve(import.meta.dirname, 'out/mcp');
const NATIVE = 'better-sqlite3';
const builtins = new Set(builtinModules);

function mcpStandalone(): Plugin {
  return {
    name: 'taskboard-mcp-standalone',
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        for (const id of [...chunk.imports, ...chunk.dynamicImports]) {
          const ok = id in bundle || id.startsWith('node:') || builtins.has(id) || id === NATIVE;
          if (!ok) this.error(`MCP bundle must be standalone, but ${chunk.fileName} imports "${id}".`);
        }
      }
    },
    closeBundle() {
      const pkgDir = dirname(createRequire(import.meta.url).resolve(`${NATIVE}/package.json`));
      const target = join(OUT_DIR, 'node_modules', NATIVE);
      const prebuild = join('prebuilds', `${process.platform}-${process.arch}.node`);
      if (!existsSync(join(pkgDir, prebuild))) throw new Error(`${NATIVE}: no prebuild ${prebuild}`);
      mkdirSync(join(target, 'prebuilds'), { recursive: true });
      for (const f of ['package.json', 'LICENSE', 'lib', prebuild]) {
        cpSync(join(pkgDir, f), join(target, f), { recursive: true });
      }
    },
  };
}

export default defineConfig({
  main: {
    build: {
      outDir: OUT_DIR,
      rollupOptions: {
        input: { mcp: resolve(import.meta.dirname, 'src/main/mcp.ts') },
        output: { entryFileNames: '[name].mjs', chunkFileNames: 'chunks/[name]-[hash].mjs' },
      },
    },
    plugins: [mcpStandalone()],
  },
});
