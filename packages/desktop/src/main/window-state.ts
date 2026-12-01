import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Main-process-only state, kept in `window-state.json` next to the DB. Not exposed over IPC. */
export interface WindowState {
  main?: Bounds & { maximized: boolean };
  widget?: Bounds;
  /** The "still running in the tray" hint was shown once. */
  closeHintShown: boolean;
  /** "Start with Windows" was set to its default (on) on the first run of the installed app. */
  autoStartInitialized: boolean;
}

export interface WindowStateStore {
  get(): WindowState;
  update(patch: Partial<WindowState>): void;
}

const EMPTY: WindowState = { closeHintShown: false, autoStartInitialized: false };

function isBounds(v: unknown): v is Bounds {
  if (!v || typeof v !== 'object') return false;
  const b = v as Record<string, unknown>;
  return (
    ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k])) &&
    (b.width as number) > 0 &&
    (b.height as number) > 0
  );
}

function pickBounds(b: Bounds): Bounds {
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
}

export function parseWindowState(raw: unknown): WindowState {
  const state: WindowState = { ...EMPTY };
  if (!raw || typeof raw !== 'object') return state;
  const r = raw as Record<string, unknown>;
  if (isBounds(r.main)) {
    state.main = { ...pickBounds(r.main), maximized: (r.main as { maximized?: unknown }).maximized === true };
  }
  if (isBounds(r.widget)) state.widget = pickBounds(r.widget);
  state.closeHintShown = r.closeHintShown === true;
  state.autoStartInitialized = r.autoStartInitialized === true;
  return state;
}

/** JSON file store. Missing or broken files fall back to defaults. Writes are atomic (temp + rename). */
export function createWindowStateStore(filePath: string): WindowStateStore {
  let current: WindowState;
  try {
    current = parseWindowState(JSON.parse(readFileSync(filePath, 'utf8')));
  } catch {
    current = { ...EMPTY };
  }
  return {
    get: () => structuredClone(current),
    update(patch) {
      current = parseWindowState({ ...current, ...patch });
      try {
        mkdirSync(dirname(filePath), { recursive: true });
        const tmp = `${filePath}.tmp`;
        writeFileSync(tmp, JSON.stringify(current, null, 2), 'utf8');
        renameSync(tmp, filePath);
      } catch (err) {
        console.error('[taskboard] could not save window state:', err);
      }
    },
  };
}

/**
 * Returns `saved` if enough of it is on one of the screens (`workAreas`) to grab it again:
 * at least 64×32 px of its top part. Otherwise null (e.g. the monitor it was on is gone).
 */
const WIDGET_SIZE = { width: 280, height: 360 };
const WIDGET_MARGIN = 16;

/**
 * Where the widget opens when no position is saved: top-right when always-on-top, bottom-right on the
 * desktop (desktop icons fill from the top-left, and often also sit at the top-right).
 */
export function defaultWidgetBounds(workArea: Bounds, mode: 'on-desktop' | 'always-on-top'): Bounds {
  const x = workArea.x + workArea.width - WIDGET_SIZE.width - WIDGET_MARGIN;
  const y =
    mode === 'on-desktop'
      ? workArea.y + workArea.height - WIDGET_SIZE.height - WIDGET_MARGIN
      : workArea.y + WIDGET_MARGIN;
  return { ...WIDGET_SIZE, x, y };
}

export function visibleBounds<B extends Bounds>(saved: B | undefined, workAreas: readonly Bounds[]): B | null {
  if (!saved) return null;
  const top: Bounds = { x: saved.x, y: saved.y, width: saved.width, height: Math.min(saved.height, 40) };
  const ok = workAreas.some((a) => {
    const w = Math.min(top.x + top.width, a.x + a.width) - Math.max(top.x, a.x);
    const h = Math.min(top.y + top.height, a.y + a.height) - Math.max(top.y, a.y);
    return w >= 64 && h >= 32;
  });
  return ok ? saved : null;
}
