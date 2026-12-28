import { randomUUID } from 'node:crypto';
import type { BoardArrow, BoardPosition } from '../domains/boardLayout/model.js';
import type { BoardLayoutRepository } from '../domains/boardLayout/repository.js';
import { CATEGORY_SEEDS, type Category } from '../domains/categories/model.js';
import type { CategoryRepository } from '../domains/categories/repository.js';
import type { Milestone } from '../domains/milestones/model.js';
import type { MilestoneRepository } from '../domains/milestones/repository.js';
import type { Note } from '../domains/notes/model.js';
import type { NoteRepository } from '../domains/notes/repository.js';
import type { ReminderKind } from '../domains/reminders/model.js';
import type { Subtask } from '../domains/subtasks/model.js';
import type { SubtaskRepository } from '../domains/subtasks/repository.js';
import type { ReminderRepository } from '../domains/reminders/repository.js';
import { TASK_STATUSES, type Task, type TaskFilter, type TaskStatus } from '../domains/tasks/model.js';
import type { TaskRepository } from '../domains/tasks/repository.js';
import type { Repositories } from '../services.js';

/** In-memory repositories for unit tests. Mimics the SQLite cascades. Test-only. */
export function createMemoryRepositories(options: { seed?: boolean } = {}): Repositories {
  const categories = new Map<string, Category>();
  const tasks = new Map<string, Task>();
  const notes = new Map<string, Note>();
  const subtasks = new Map<string, Subtask>();
  const milestones = new Map<string, Milestone>();
  const positions = new Map<string, BoardPosition>();
  const arrows = new Map<string, BoardArrow>();
  const sent = new Map<string, string>();
  const sentKey = (taskId: string, kind: ReminderKind) => `${taskId}:${kind}`;

  if (options.seed !== false) {
    for (const seed of CATEGORY_SEEDS) {
      const id = randomUUID();
      categories.set(id, { id, ...seed });
    }
  }

  const statusOrder = (s: TaskStatus) => TASK_STATUSES.indexOf(s);
  const byStatusThenPosition = (a: Task, b: Task) =>
    statusOrder(a.status) - statusOrder(b.status) || a.position - b.position;

  const taskRepo: TaskRepository = {
    get: (id) => clone(tasks.get(id)),
    list(filter: TaskFilter) {
      const search = filter.search?.toLocaleLowerCase();
      return [...tasks.values()]
        .filter((t) => filter.includeArchived || !t.archivedAt)
        .filter((t) => !filter.status || t.status === filter.status)
        .filter((t) => !filter.categoryId || t.categoryId === filter.categoryId)
        .filter((t) => !filter.milestoneId || t.milestoneId === filter.milestoneId)
        .filter((t) => !filter.dueBefore || (t.dueAt !== null && t.dueAt < filter.dueBefore))
        .filter(
          (t) =>
            !search ||
            t.title.toLocaleLowerCase().includes(search) ||
            (t.description ?? '').toLocaleLowerCase().includes(search),
        )
        .sort(byStatusThenPosition)
        .map((t) => ({ ...t }));
    },
    listColumn: (status) =>
      [...tasks.values()]
        .filter((t) => t.status === status && !t.archivedAt)
        .sort(byStatusThenPosition)
        .map((t) => ({ ...t })),
    maxPosition(status) {
      const positions = [...tasks.values()].filter((t) => t.status === status).map((t) => t.position);
      return positions.length ? Math.max(...positions) : null;
    },
    insert: (task) => void tasks.set(task.id, { ...task }),
    update: (task) => {
      if (tasks.get(task.id)?.milestoneId !== task.milestoneId) arrows.delete(task.id);
      tasks.set(task.id, { ...task });
    },
    delete(id) {
      tasks.delete(id);
      positions.delete(`task:${id}`);
      arrows.delete(id);
      for (const note of [...notes.values()]) if (note.taskId === id) notes.delete(note.id);
      for (const sub of [...subtasks.values()]) if (sub.taskId === id) subtasks.delete(sub.id);
      sent.delete(sentKey(id, 'remind'));
      sent.delete(sentKey(id, 'due'));
    },
    reassignCategory(from, to) {
      for (const t of tasks.values()) if (t.categoryId === from) t.categoryId = to;
    },
  };

  const categoryRepo: CategoryRepository = {
    get: (id) => clone(categories.get(id)),
    getDefault: () => clone([...categories.values()].find((c) => c.isDefault)),
    list: () => [...categories.values()].map((c) => ({ ...c })),
    insert: (c) => void categories.set(c.id, { ...c }),
    update: (c) => void categories.set(c.id, { ...c }),
    delete: (id) => void categories.delete(id),
  };

  const noteRepo: NoteRepository = {
    get: (id) => clone(notes.get(id)),
    listForTask: (taskId) =>
      [...notes.values()]
        .filter((n) => n.taskId === taskId)
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
        .map((n) => ({ ...n })),
    insert: (n) => void notes.set(n.id, { ...n }),
    update: (n) => void notes.set(n.id, { ...n }),
    delete: (id) => void notes.delete(id),
  };

  const reminderRepo: ReminderRepository = {
    getSentFor: (taskId, kind) => sent.get(sentKey(taskId, kind)) ?? null,
    markSent: (taskId, kind, sentFor) => void sent.set(sentKey(taskId, kind), sentFor),
  };

  const subtaskRepo: SubtaskRepository = {
    get: (id) => clone(subtasks.get(id)),
    listForTask: (taskId) =>
      [...subtasks.values()]
        .filter((s) => s.taskId === taskId)
        .sort((a, b) => a.position - b.position)
        .map((s) => ({ ...s })),
    countsByTask() {
      const out: Record<string, { done: number; total: number }> = {};
      for (const s of subtasks.values()) {
        const c = (out[s.taskId] ??= { done: 0, total: 0 });
        c.total += 1;
        if (s.done) c.done += 1;
      }
      return out;
    },
    insert: (s) => void subtasks.set(s.id, { ...s }),
    update: (s) => void subtasks.set(s.id, { ...s }),
    delete: (id) => void subtasks.delete(id),
  };

  const milestoneRepo: MilestoneRepository = {
    get: (id) => clone(milestones.get(id)),
    list: () =>
      [...milestones.values()]
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
        .map((m) => ({ ...m })),
    insert: (m) => void milestones.set(m.id, { ...m }),
    update: (m) => void milestones.set(m.id, { ...m }),
    delete(id) {
      milestones.delete(id);
      positions.delete(`milestone:${id}`);
      for (const a of [...arrows.values()]) if (a.milestoneId === id) arrows.delete(a.taskId);
      for (const t of tasks.values()) if (t.milestoneId === id) t.milestoneId = null;
    },
    reassignCategory(from, to) {
      for (const m of milestones.values()) if (m.categoryId === from) m.categoryId = to;
    },
  };

  const boardLayoutRepo: BoardLayoutRepository = {
    list: () => [...positions.values()].map((p) => ({ ...p })),
    upsert: (p) => void positions.set(`${p.kind}:${p.id}`, { ...p }),
    listArrows: () => structuredClone([...arrows.values()]),
    upsertArrow: (a) => void arrows.set(a.taskId, structuredClone(a)),
    deleteArrow: (taskId) => void arrows.delete(taskId),
  };

  return {
    tasks: taskRepo,
    categories: categoryRepo,
    notes: noteRepo,
    reminders: reminderRepo,
    subtasks: subtaskRepo,
    milestones: milestoneRepo,
    boardLayout: boardLayoutRepo,
  };
}

function clone<T extends object>(value: T | undefined): T | null {
  return value ? { ...value } : null;
}
