import type { TaskBoard } from '@taskboard/core';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Archives (soft-deletes) done tasks completed at least `days` days before `now`.
 * Uses only the existing core services. Returns how many tasks were archived.
 */
export function archiveOldDone(board: Pick<TaskBoard, 'tasks'>, days: number, now: Date = new Date()): number {
  const cutoff = now.getTime() - days * DAY_MS;
  let archived = 0;
  for (const task of board.tasks.list({ status: 'done' })) {
    if (task.completedAt && Date.parse(task.completedAt) <= cutoff) {
      board.tasks.delete(task.id);
      archived++;
    }
  }
  return archived;
}
