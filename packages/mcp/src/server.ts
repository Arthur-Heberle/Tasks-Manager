import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  DomainError,
  NotFoundError,
  PRIORITIES,
  SORT_DIRECTIONS,
  SORT_FIELDS,
  TASK_STATUSES,
  ValidationError,
  defaultDueAt,
  isSortRules,
  sortTasks,
  type Category,
  doneMilestoneIds,
  type Milestone,
  type Note,
  type Services,
  type Subtask,
  type Task,
} from '@taskboard/core';
import { z } from 'zod';
import { readDefaultDueDays } from './savedDefaultDue.js';
import { readSavedSort } from './savedSort.js';

const DATE_HELP =
  'ISO 8601 datetime, e.g. 2026-12-01T09:00:00-03:00. Without an offset it is read in this computer\'s local time zone.';

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

/** Tool output shape (snake_case, category and milestone shown by name). */
function taskView(task: Task, categories: Map<string, Category>, milestones: Map<string, Milestone>) {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    status: task.status,
    category: categories.get(task.categoryId)?.name ?? task.categoryId,
    priority: task.priority,
    due_at: task.dueAt,
    remind_at: task.remindAt,
    position: task.position,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
    completed_at: task.completedAt,
    archived_at: task.archivedAt,
    milestone: task.milestoneId ? (milestones.get(task.milestoneId)?.title ?? task.milestoneId) : null,
    milestone_id: task.milestoneId,
  };
}

function milestoneView(m: Milestone, categories: Map<string, Category>, done: ReadonlySet<string>) {
  return {
    id: m.id,
    title: m.title,
    description: m.description,
    date: m.date,
    category: categories.get(m.categoryId)?.name ?? m.categoryId,
    done: done.has(m.id),
    created_at: m.createdAt,
    updated_at: m.updatedAt,
  };
}

function noteView(note: Note) {
  return {
    id: note.id,
    body: note.body,
    author: note.author,
    created_at: note.createdAt,
    updated_at: note.updatedAt,
  };
}

function subtaskView(s: Subtask) {
  return {
    id: s.id,
    title: s.title,
    note: s.note,
    done: s.done,
    position: s.position,
  };
}

function ok(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

function fail(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

/** Runs a tool body and turns domain errors into readable tool errors. */
function handle<A>(fn: (args: A) => unknown): (args: A) => Promise<CallToolResult> {
  return async (args) => {
    try {
      return ok(fn(args));
    } catch (err) {
      if (err instanceof DomainError) return fail(err.message);
      return fail(`Unexpected error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };
}

export interface TaskBoardServerOptions {
  /**
   * The desktop app's `settings.json`, read for the saved task sort (omitted: never sort) and the default due
   * date of new tasks (omitted: the app's default, 1 day).
   */
  settingsPath?: string;
}

export function createTaskBoardServer(
  board: Services,
  version = '0.1.0',
  options: TaskBoardServerOptions = {},
): McpServer {
  const server = new McpServer({ name: 'taskboard', version });

  const categoryMap = () => new Map(board.categories.list().map((c) => [c.id, c]));
  const milestoneMap = () => new Map(board.milestones.list().map((m) => [m.id, m]));
  const doneMilestones = () => doneMilestoneIds(board.tasks.list({ includeArchived: true }));
  const view = (task: Task) => taskView(task, categoryMap(), milestoneMap());

  /** Milestone inputs are an id or a title (case-insensitive, must be unique). */
  const milestoneIdByRef = (ref: string): string => {
    const all = board.milestones.list();
    const byId = all.find((m) => m.id === ref);
    if (byId) return byId.id;
    const key = ref.trim().toLocaleLowerCase();
    const matches = all.filter((m) => m.title.toLocaleLowerCase() === key);
    if (matches.length === 1) return matches[0]!.id;
    if (matches.length > 1) {
      throw new ValidationError(`Several milestones are named "${ref}". Use the id: ${matches.map((m) => m.id).join(', ')}`);
    }
    const titles = all.map((m) => m.title).join(', ') || '(none)';
    throw new ValidationError(`Unknown milestone "${ref}". Available: ${titles}`);
  };

  /** Category inputs are names, matched case-insensitively. */
  const categoryIdByName = (name: string): string => {
    const category = board.categories.findByName(name);
    if (!category) {
      const names = board.categories.list().map((c) => c.name).join(', ');
      throw new ValidationError(`Unknown category "${name}". Available: ${names}`);
    }
    return category.id;
  };

  const requireTask = (id: string): Task => {
    const task = board.tasks.get(id);
    if (!task) throw new NotFoundError('Task', id);
    return task;
  };

  const status = z.enum(TASK_STATUSES);
  const priority = z.enum(PRIORITIES);
  const id = z.string().min(1).describe('Task id');

  server.registerTool(
    'list_tasks',
    {
      title: 'List tasks',
      description:
        "List tasks, grouped by status (todo, doing, done). Inside each status the order is the user's saved sort when they turned one on in the app (Done only if they chose to sort it too), otherwise board position. Pass `sort` to use your own rules instead (applied to every status): rule 1 decides first, later rules break ties; empty values (no due date, no milestone…) always go last. Directions: priority asc = high first; dates asc = soonest first; title asc = A–Z; subtasks asc = least done first. Archived (deleted) tasks are hidden unless include_archived is true.",
      inputSchema: {
        status: status.optional(),
        category: z.string().optional().describe('Category name (case-insensitive)'),
        due_before: z.string().optional().describe(`Only tasks due strictly before this time. ${DATE_HELP}`),
        search: z.string().optional().describe('Case-insensitive text in title or description'),
        milestone: z.string().optional().describe('Milestone title (case-insensitive) or id'),
        include_archived: z.boolean().optional(),
        sort: z
          .array(z.object({ field: z.enum(SORT_FIELDS), direction: z.enum(SORT_DIRECTIONS) }))
          .optional()
          .describe('Sort rules in order, each field at most once. Overrides the saved sort.'),
      },
      annotations: READ,
    },
    handle((a) => {
      const map = categoryMap();
      const milestones = milestoneMap();
      if (a.sort !== undefined && !isSortRules(a.sort)) throw new ValidationError('sort: each field can be used only once');
      const tasks = board.tasks.list({
        status: a.status,
        categoryId: a.category === undefined ? undefined : categoryIdByName(a.category),
        milestoneId: a.milestone === undefined ? undefined : milestoneIdByRef(a.milestone),
        dueBefore: a.due_before,
        search: a.search,
        includeArchived: a.include_archived,
      });
      const sort = a.sort?.length ? { rules: a.sort, sortDone: true } : readSavedSort(options.settingsPath);
      const ordered = sort
        ? sortTasks(tasks, sort, {
            milestoneDates: Object.fromEntries([...milestones.values()].map((m) => [m.id, m.date])),
            subtaskCounts: board.subtasks.countsByTask(),
          })
        : tasks;
      return ordered.map((t) => taskView(t, map, milestones));
    }),
  );

  server.registerTool(
    'get_task',
    {
      title: 'Get task',
      description: 'Get one task with its subtasks (in order) and its notes (oldest first).',
      inputSchema: { id },
      annotations: READ,
    },
    handle((a) => ({
      ...view(requireTask(a.id)),
      subtasks: board.subtasks.listForTask(a.id).map(subtaskView),
      notes: board.notes.listForTask(a.id).map(noteView),
    })),
  );

  server.registerTool(
    'list_categories',
    {
      title: 'List categories',
      description: 'List categories. The default one (is_default) receives tasks created without a category.',
      inputSchema: {},
      annotations: READ,
    },
    handle(() =>
      board.categories.list().map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        abbreviation: c.abbreviation,
        is_default: c.isDefault,
      })),
    ),
  );

  server.registerTool(
    'create_task',
    {
      title: 'Create task',
      description:
        'Create a task in To do (bottom of the column). Without a category it goes to the default category; default priority is med. Without due_at it gets the default due date set in the app (by default the next day at 09:00 local; it may be none); pass due_at: null for no due date.',
      inputSchema: {
        title: z.string().min(1),
        description: z.string().optional().describe('Markdown'),
        category: z.string().optional().describe('Category name (case-insensitive)'),
        priority: priority.optional(),
        due_at: z
          .string()
          .nullable()
          .optional()
          .describe(`${DATE_HELP} Omitted: the app's default due date. null: no due date.`),
        remind_at: z.string().optional().describe(DATE_HELP),
        milestone: z.string().optional().describe('Milestone title (case-insensitive) or id'),
      },
      annotations: WRITE,
    },
    handle((a) =>
      view(
        board.tasks.create({
          title: a.title,
          description: a.description,
          categoryId: a.category === undefined ? undefined : categoryIdByName(a.category),
          priority: a.priority,
          dueAt: a.due_at === undefined ? defaultDueAt(readDefaultDueDays(options.settingsPath), new Date()) : a.due_at,
          remindAt: a.remind_at,
          milestoneId: a.milestone === undefined ? undefined : milestoneIdByRef(a.milestone),
        }),
      ),
    ),
  );

  server.registerTool(
    'update_task',
    {
      title: 'Update task',
      description:
        'Edit a task. Only the given fields change. Pass null to clear description, due_at, remind_at or milestone. A task belongs to at most one milestone; if its due date ends up after its milestone, the milestone moves to that date. Use move_task / complete_task to change status.',
      inputSchema: {
        id,
        title: z.string().min(1).optional(),
        description: z.string().nullable().optional().describe('Markdown, or null to clear'),
        category: z.string().optional().describe('Category name (case-insensitive)'),
        priority: priority.optional(),
        due_at: z.string().nullable().optional().describe(`${DATE_HELP} null clears it.`),
        remind_at: z.string().nullable().optional().describe(`${DATE_HELP} null clears it.`),
        milestone: z.string().nullable().optional().describe('Milestone title (case-insensitive) or id; null unlinks'),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    handle((a) =>
      view(
        board.tasks.update(a.id, {
          milestoneId: a.milestone === undefined ? undefined : a.milestone === null ? null : milestoneIdByRef(a.milestone),
          title: a.title,
          description: a.description,
          categoryId: a.category === undefined ? undefined : categoryIdByName(a.category),
          priority: a.priority,
          dueAt: a.due_at,
          remindAt: a.remind_at,
        }),
      ),
    ),
  );

  server.registerTool(
    'move_task',
    {
      title: 'Move task',
      description: 'Move a task to another column (bottom). Moving to done marks it completed; moving out clears that.',
      inputSchema: { id, status },
      annotations: { ...WRITE, idempotentHint: true },
    },
    handle((a) => view(board.tasks.move(a.id, a.status))),
  );

  server.registerTool(
    'complete_task',
    {
      title: 'Complete task',
      description: 'Mark a task as done.',
      inputSchema: { id },
      annotations: { ...WRITE, idempotentHint: true },
    },
    handle((a) => view(board.tasks.complete(a.id))),
  );

  server.registerTool(
    'add_note',
    {
      title: 'Add note',
      description: 'Add a markdown note to a task\'s history (author: claude). Use it to log what you did.',
      inputSchema: { id, body: z.string().min(1).describe('Markdown') },
      annotations: WRITE,
    },
    handle((a) => noteView(board.notes.add(a.id, a.body, 'claude'))),
  );

  server.registerTool(
    'add_subtask',
    {
      title: 'Add subtask',
      description: "Add a checklist subtask to the bottom of a task's subtask list.",
      inputSchema: { id, title: z.string().min(1) },
      annotations: WRITE,
    },
    handle((a) => subtaskView(board.subtasks.add(a.id, a.title))),
  );

  server.registerTool(
    'update_subtask',
    {
      title: 'Update subtask',
      description:
        'Edit a subtask. Only the given fields change. note: null clears it. done: true ticks it; ticking the last open subtask completes the task, and unticking a subtask of a done task moves the task back to doing.',
      inputSchema: {
        subtask_id: z.string().min(1).describe('Subtask id (from get_task)'),
        title: z.string().min(1).optional(),
        note: z.string().nullable().optional().describe('Plain text or markdown, or null to clear'),
        done: z.boolean().optional(),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    handle((a) => {
      if (a.title !== undefined || a.note !== undefined) {
        board.subtasks.update(a.subtask_id, { title: a.title, note: a.note });
      }
      if (a.done !== undefined) return subtaskView(board.subtasks.setDone(a.subtask_id, a.done));
      const subtask = board.subtasks.get(a.subtask_id);
      if (!subtask) throw new NotFoundError('Subtask', a.subtask_id);
      return subtaskView(subtask);
    }),
  );

  server.registerTool(
    'delete_subtask',
    {
      title: 'Delete subtask',
      description: 'Permanently delete a subtask.',
      inputSchema: { subtask_id: z.string().min(1).describe('Subtask id (from get_task)') },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    handle((a) => {
      board.subtasks.delete(a.subtask_id);
      return { ok: true, subtask_id: a.subtask_id, deleted: true };
    }),
  );

  const milestoneId = z.string().min(1).describe('Milestone id or title (case-insensitive)');

  server.registerTool(
    'list_milestones',
    {
      title: 'List milestones',
      description:
        'List roadmap milestones by date, with the titles of their linked tasks. `done` is automatic: true when a milestone has linked tasks and all of them are done.',
      inputSchema: { category: z.string().optional().describe('Category name (case-insensitive)') },
      annotations: READ,
    },
    handle((a) => {
      const categories = categoryMap();
      const categoryId = a.category === undefined ? undefined : categoryIdByName(a.category);
      const done = doneMilestones();
      return board.milestones
        .list()
        .filter((m) => !categoryId || m.categoryId === categoryId)
        .map((m) => ({
          ...milestoneView(m, categories, done),
          tasks: board.tasks.list({ milestoneId: m.id }).map((t) => ({ id: t.id, title: t.title, due_at: t.dueAt })),
        }));
    }),
  );

  server.registerTool(
    'create_milestone',
    {
      title: 'Create milestone',
      description: 'Create a roadmap milestone. Without a category it goes to the default category.',
      inputSchema: {
        title: z.string().min(1),
        date: z.string().describe(DATE_HELP),
        description: z.string().optional().describe('Markdown'),
        category: z.string().optional().describe('Category name (case-insensitive)'),
      },
      annotations: WRITE,
    },
    handle((a) =>
      milestoneView(
        board.milestones.create({
          title: a.title,
          date: a.date,
          description: a.description,
          categoryId: a.category === undefined ? undefined : categoryIdByName(a.category),
        }),
        categoryMap(),
        doneMilestones(),
      ),
    ),
  );

  server.registerTool(
    'update_milestone',
    {
      title: 'Update milestone',
      description:
        'Edit a milestone. Only the given fields change. Moving a milestone does not move its tasks. Pass null to clear the description.',
      inputSchema: {
        milestone: milestoneId,
        title: z.string().min(1).optional(),
        date: z.string().optional().describe(DATE_HELP),
        description: z.string().nullable().optional().describe('Markdown, or null to clear'),
        category: z.string().optional().describe('Category name (case-insensitive)'),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    handle((a) =>
      milestoneView(
        board.milestones.update(milestoneIdByRef(a.milestone), {
          title: a.title,
          date: a.date,
          description: a.description,
          categoryId: a.category === undefined ? undefined : categoryIdByName(a.category),
        }),
        categoryMap(),
        doneMilestones(),
      ),
    ),
  );

  server.registerTool(
    'delete_milestone',
    {
      title: 'Delete milestone',
      description: 'Permanently delete a milestone. Its tasks stay; they are just unlinked from it.',
      inputSchema: { milestone: milestoneId },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    handle((a) => {
      const id = milestoneIdByRef(a.milestone);
      board.milestones.delete(id);
      return { ok: true, id, deleted: true };
    }),
  );

  server.registerTool(
    'delete_task',
    {
      title: 'Delete task',
      description:
        'Delete (archive) a task. It disappears from the board; the user can restore or permanently delete it from the app\'s archive.',
      inputSchema: { id },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    handle((a) => {
      board.tasks.delete(a.id);
      return { ok: true, id: a.id, archived: true };
    }),
  );

  return server;
}
