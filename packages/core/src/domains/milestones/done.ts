import type { Task } from '../tasks/model.js';

/**
 * Ids of the finished milestones: at least one linked task is done and none is still open. It is worked out
 * from the tasks, never stored. Pass the archived tasks too: a done task keeps counting after it is archived
 * (auto-archive must not reopen a milestone), while an unfinished archived task was deleted and doesn't count.
 */
export function doneMilestoneIds(tasks: Iterable<Pick<Task, 'milestoneId' | 'status' | 'archivedAt'>>): Set<string> {
  const done = new Set<string>();
  const open = new Set<string>();
  for (const { milestoneId, status, archivedAt } of tasks) {
    if (!milestoneId) continue;
    if (status === 'done') done.add(milestoneId);
    else if (!archivedAt) open.add(milestoneId);
  }
  for (const id of open) done.delete(id);
  return done;
}
