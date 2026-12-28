import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isDefaultDueDays, isSortRules, type Priority, type SortRule } from '@taskboard/core';
import {
  BLACKBOARD_ZOOM_MAX,
  BLACKBOARD_ZOOM_MIN,
  DEFAULT_SETTINGS,
  ROADMAP_LAYOUTS,
  ROADMAP_SCALE_MAX,
  ROADMAP_SCALE_MIN,
  ROADMAP_ZOOMS,
  SWITCHERS,
  THEMES,
  WIDGET_MODES,
  WIDGET_OPACITY_MIN,
  type BlackboardViewport,
  type Settings,
} from '../shared/api.js';
import { isValidAccelerator } from '../shared/hotkey.js';

const PRIORITIES: readonly Priority[] = ['low', 'med', 'high'];

export interface SettingsStore {
  get(): Settings;
  /** Validates and saves a partial update. Throws on invalid values. */
  set(patch: Partial<Settings>): Settings;
}

export class SettingsError extends Error {
  readonly code = 'VALIDATION';
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/** Settings kept in a JSON file. Unknown or invalid keys in the file fall back to defaults. */
export function createSettingsStore(filePath: string): SettingsStore {
  let current = load(filePath);
  return {
    get: () => clone(current),
    set(patch) {
      const next = clone(current);
      for (const [key, value] of Object.entries(patch ?? {})) {
        if (!(key in DEFAULT_SETTINGS)) throw new SettingsError(`Unknown setting: ${key}`);
        const k = key as keyof Settings;
        if (!isValid(k, value)) throw new SettingsError(`Invalid value for ${key}: ${JSON.stringify(value)}`);
        assign(next, k, value);
      }
      save(filePath, next);
      current = next;
      return clone(current);
    },
  };
}

function load(filePath: string): Settings {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return clone(DEFAULT_SETTINGS);
  }
  const settings = clone(DEFAULT_SETTINGS);
  if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw)) {
      if (key in DEFAULT_SETTINGS && isValid(key as keyof Settings, value)) {
        assign(settings, key as keyof Settings, value);
      }
    }
  }
  return settings;
}

/** Atomic write: temp file + rename. */
function save(filePath: string, settings: Settings): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  writeFileSync(tmp, JSON.stringify(settings, null, 2), 'utf8');
  renameSync(tmp, filePath);
}

function isValid(key: keyof Settings, value: unknown): boolean {
  switch (key) {
    case 'theme':
      return (THEMES as readonly unknown[]).includes(value);
    case 'switcher':
      return (SWITCHERS as readonly unknown[]).includes(value);
    case 'lastView':
      return typeof value === 'string' && value.length > 0 && value.length <= 64;
    case 'autoArchiveDays':
      return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 365;
    case 'defaultDueDays':
      return isDefaultDueDays(value);
    case 'visiblePriorities':
      return Array.isArray(value) && value.every((p) => (PRIORITIES as readonly unknown[]).includes(p));
    case 'hotkey':
      return isValidAccelerator(value);
    case 'widgetEnabled':
    case 'widgetShowDone':
    case 'roadmapAutoScale':
    case 'taskSortEnabled':
    case 'taskSortDone':
      return typeof value === 'boolean';
    case 'widgetMode':
      return (WIDGET_MODES as readonly unknown[]).includes(value);
    case 'widgetOpacity':
      return typeof value === 'number' && value >= WIDGET_OPACITY_MIN && value <= 1;
    case 'roadmapZoom':
      return (ROADMAP_ZOOMS as readonly unknown[]).includes(value);
    case 'roadmapLayout':
      return (ROADMAP_LAYOUTS as readonly unknown[]).includes(value);
    case 'roadmapScale':
      return (
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        Object.keys(value).length === ROADMAP_LAYOUTS.length &&
        ROADMAP_LAYOUTS.every((l) => {
          const v = (value as Record<string, unknown>)[l];
          return typeof v === 'number' && v >= ROADMAP_SCALE_MIN && v <= ROADMAP_SCALE_MAX;
        })
      );
    case 'blackboardViewport': {
      if (value === null) return true;
      if (typeof value !== 'object') return false;
      const { x, y, zoom } = value as Record<string, unknown>;
      return (
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        typeof zoom === 'number' &&
        zoom >= BLACKBOARD_ZOOM_MIN &&
        zoom <= BLACKBOARD_ZOOM_MAX
      );
    }
    case 'taskSortRules':
      return isSortRules(value);
    case 'categoryFilter':
    case 'roadmapCategoryFilter':
    case 'blackboardCategoryFilter':
      return (
        Array.isArray(value) &&
        value.length <= 200 &&
        value.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 64)
      );
  }
}

function assign(settings: Settings, key: keyof Settings, value: unknown): void {
  const normalized =
    key === 'visiblePriorities'
      ? PRIORITIES.filter((p) => (value as Priority[]).includes(p))
      : key === 'categoryFilter' || key === 'roadmapCategoryFilter' || key === 'blackboardCategoryFilter'
        ? [...new Set(value as string[])]
        : key === 'roadmapScale'
          ? { ...(value as Settings['roadmapScale']) }
          : key === 'taskSortRules'
            ? (value as SortRule[]).map(({ field, direction }) => ({ field, direction }))
            : key === 'blackboardViewport' && value
              ? pickViewport(value as BlackboardViewport)
              : value;
  (settings as unknown as Record<string, unknown>)[key] = normalized;
}

function pickViewport({ x, y, zoom }: BlackboardViewport): BlackboardViewport {
  return { x, y, zoom };
}

function clone(settings: Settings): Settings {
  return {
    ...settings,
    visiblePriorities: [...settings.visiblePriorities],
    categoryFilter: [...settings.categoryFilter],
    roadmapCategoryFilter: [...settings.roadmapCategoryFilter],
    roadmapScale: { ...settings.roadmapScale },
    blackboardCategoryFilter: [...settings.blackboardCategoryFilter],
    blackboardViewport: settings.blackboardViewport && { ...settings.blackboardViewport },
    taskSortRules: settings.taskSortRules.map((r) => ({ ...r })),
  };
}
