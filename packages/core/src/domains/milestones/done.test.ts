import { describe, expect, it } from 'vitest';
import type { TaskStatus } from '../tasks/model.js';
import { doneMilestoneIds } from './done.js';

const task = (milestoneId: string | null, status: TaskStatus, archived = false) => ({
  milestoneId,
  status,
  archivedAt: archived ? '2026-01-01T00:00:00.000Z' : null,
});
const done = (...tasks: ReturnType<typeof task>[]) => [...doneMilestoneIds(tasks)];

describe('doneMilestoneIds', () => {
  it('is done only when every linked task is', () => {
    expect(done(task('a', 'done'), task('a', 'done'), task('b', 'done'), task('b', 'doing'), task('c', 'todo'))).toEqual(['a']);
    expect(done(task('b', 'todo'), task('b', 'done'))).toEqual([]);
  });

  it('needs a linked task', () => {
    expect(done()).toEqual([]);
    expect(done(task(null, 'done'))).toEqual([]);
  });

  it('archived: done tasks still count, unfinished ones do not', () => {
    expect(done(task('a', 'done', true))).toEqual(['a']);
    expect(done(task('a', 'done'), task('a', 'todo', true))).toEqual(['a']);
    expect(done(task('a', 'todo', true))).toEqual([]);
    expect(done(task('a', 'done', true), task('a', 'todo'))).toEqual([]);
  });
});
