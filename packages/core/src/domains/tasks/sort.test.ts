import { describe, expect, it } from 'vitest';
import type { Task } from './model.js';
import { compareByRules, isSortRules, sortTasks, type SortContext, type SortRule } from './sort.js';

let seq = 0;
function task(over: Partial<Task> = {}): Task {
  seq += 1;
  return {
    id: `t${String(seq).padStart(3, '0')}`,
    title: `Task ${seq}`,
    description: null,
    status: 'todo',
    categoryId: 'c',
    priority: 'med',
    dueAt: null,
    remindAt: null,
    position: seq,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    completedAt: null,
    archivedAt: null,
    milestoneId: null,
    ...over,
  };
}

const empty: SortContext = { milestoneDates: {}, subtaskCounts: {} };
const titles = (tasks: Task[]) => tasks.map((t) => t.title);
const sortBy = (tasks: Task[], rules: SortRule[], ctx: SortContext = empty) =>
  [...tasks].sort(compareByRules(rules, ctx));

describe('compareByRules', () => {
  it('priority: asc = high first, desc = low first', () => {
    const list = [task({ title: 'm', priority: 'med' }), task({ title: 'l', priority: 'low' }), task({ title: 'h', priority: 'high' })];
    expect(titles(sortBy(list, [{ field: 'priority', direction: 'asc' }]))).toEqual(['h', 'm', 'l']);
    expect(titles(sortBy(list, [{ field: 'priority', direction: 'desc' }]))).toEqual(['l', 'm', 'h']);
  });

  it('dates: asc = soonest first; empty values always last', () => {
    const list = [
      task({ title: 'none' }),
      task({ title: 'late', dueAt: '2026-03-01T00:00:00.000Z' }),
      task({ title: 'soon', dueAt: '2026-02-01T00:00:00.000Z' }),
    ];
    expect(titles(sortBy(list, [{ field: 'dueAt', direction: 'asc' }]))).toEqual(['soon', 'late', 'none']);
    expect(titles(sortBy(list, [{ field: 'dueAt', direction: 'desc' }]))).toEqual(['late', 'soon', 'none']);
  });

  it('reminder, created and updated dates', () => {
    const a = task({ title: 'a', remindAt: '2026-05-01T00:00:00.000Z', createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-05T00:00:00.000Z' });
    const b = task({ title: 'b', remindAt: '2026-04-01T00:00:00.000Z', createdAt: '2026-01-03T00:00:00.000Z', updatedAt: '2026-01-04T00:00:00.000Z' });
    expect(titles(sortBy([a, b], [{ field: 'remindAt', direction: 'asc' }]))).toEqual(['b', 'a']);
    expect(titles(sortBy([b, a], [{ field: 'createdAt', direction: 'asc' }]))).toEqual(['a', 'b']);
    expect(titles(sortBy([a, b], [{ field: 'updatedAt', direction: 'desc' }]))).toEqual(['a', 'b']);
  });

  it('title: A–Z ignoring case, Z–A', () => {
    const list = [task({ title: 'banana' }), task({ title: 'Apple' }), task({ title: 'cherry' })];
    expect(titles(sortBy(list, [{ field: 'title', direction: 'asc' }]))).toEqual(['Apple', 'banana', 'cherry']);
    expect(titles(sortBy(list, [{ field: 'title', direction: 'desc' }]))).toEqual(['cherry', 'banana', 'Apple']);
  });

  it('milestone: by the linked milestone date; unlinked last', () => {
    const list = [task({ title: 'none' }), task({ title: 'm2', milestoneId: 'm2' }), task({ title: 'm1', milestoneId: 'm1' })];
    const ctx: SortContext = {
      milestoneDates: { m1: '2026-02-01T00:00:00.000Z', m2: '2026-03-01T00:00:00.000Z' },
      subtaskCounts: {},
    };
    expect(titles(sortBy(list, [{ field: 'milestone', direction: 'asc' }], ctx))).toEqual(['m1', 'm2', 'none']);
    expect(titles(sortBy(list, [{ field: 'milestone', direction: 'desc' }], ctx))).toEqual(['m2', 'm1', 'none']);
  });

  it('subtasks: by done / total; tasks without subtasks last', () => {
    const half = task({ title: 'half' });
    const all = task({ title: 'all' });
    const none = task({ title: 'none' });
    const ctx: SortContext = { milestoneDates: {}, subtaskCounts: { [half.id]: { done: 1, total: 2 }, [all.id]: { done: 3, total: 3 } } };
    expect(titles(sortBy([none, all, half], [{ field: 'subtasks', direction: 'asc' }], ctx))).toEqual(['half', 'all', 'none']);
    expect(titles(sortBy([none, half, all], [{ field: 'subtasks', direction: 'desc' }], ctx))).toEqual(['all', 'half', 'none']);
  });

  it('later rules break ties of earlier ones', () => {
    const list = [
      task({ title: 'h-late', priority: 'high', dueAt: '2026-03-01T00:00:00.000Z' }),
      task({ title: 'l', priority: 'low' }),
      task({ title: 'h-soon', priority: 'high', dueAt: '2026-02-01T00:00:00.000Z' }),
    ];
    const rules: SortRule[] = [
      { field: 'priority', direction: 'asc' },
      { field: 'dueAt', direction: 'asc' },
    ];
    expect(titles(sortBy(list, rules))).toEqual(['h-soon', 'h-late', 'l']);
  });

  it('falls back to position, then id', () => {
    const a = task({ title: 'a', position: 2 });
    const b = task({ title: 'b', position: 1 });
    const c = task({ title: 'c', position: 1, id: 'a-first' });
    expect(titles(sortBy([a, b, c], [{ field: 'priority', direction: 'asc' }]))).toEqual(['c', 'b', 'a']);
  });
});

describe('sortTasks', () => {
  const rules: SortRule[] = [{ field: 'title', direction: 'asc' }];
  const list = [
    task({ title: 'z-done', status: 'done', position: 0 }),
    task({ title: 'a-done', status: 'done', position: 1 }),
    task({ title: 'b', status: 'doing' }),
    task({ title: 'y', status: 'todo' }),
    task({ title: 'x', status: 'todo' }),
  ];

  it('keeps status groups and sorts inside each; Done stays in position order unless sortDone', () => {
    expect(titles(sortTasks(list, { rules, sortDone: false }, empty))).toEqual(['x', 'y', 'b', 'z-done', 'a-done']);
    expect(titles(sortTasks(list, { rules, sortDone: true }, empty))).toEqual(['x', 'y', 'b', 'a-done', 'z-done']);
  });
});

describe('isSortRules', () => {
  it('accepts valid rule lists', () => {
    expect(isSortRules([])).toBe(true);
    expect(isSortRules([{ field: 'priority', direction: 'asc' }, { field: 'dueAt', direction: 'desc' }])).toBe(true);
  });

  it('rejects bad shapes, unknown fields, bad directions and duplicates', () => {
    expect(isSortRules(null)).toBe(false);
    expect(isSortRules({})).toBe(false);
    expect(isSortRules([{ field: 'category', direction: 'asc' }])).toBe(false);
    expect(isSortRules([{ field: 'title', direction: 'up' }])).toBe(false);
    expect(isSortRules([{ field: 'title' }])).toBe(false);
    expect(isSortRules([{ field: 'title', direction: 'asc' }, { field: 'title', direction: 'desc' }])).toBe(false);
  });
});
