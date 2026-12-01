import { archiveView } from './archive/index.js';
import { boardView } from './board/index.js';
import { roadmapView } from './roadmap/index.js';
import type { ViewDefinition } from './types.js';

/**
 * Every dashboard, in switcher order. To add a view: create `views/<id>/index.ts` exporting a
 * `ViewDefinition`, then add one line here.
 */
export const VIEWS: readonly ViewDefinition[] = [
  boardView,
  roadmapView,
  archiveView,
];

export function findView(id: string | undefined, views: readonly ViewDefinition[] = VIEWS): ViewDefinition {
  return views.find((v) => v.id === id) ?? views[0]!;
}
