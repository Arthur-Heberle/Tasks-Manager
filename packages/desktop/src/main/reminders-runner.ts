import type { DueReminder, Task, TaskBoard } from '@taskboard/core';

/** One Windows notification. `taskId` null = a summary; clicking it just shows the main window. */
export interface Notice {
  title: string;
  body: string;
  taskId: string | null;
}

export interface RemindersRunnerOptions {
  board: Pick<TaskBoard, 'tasks' | 'reminders'>;
  show: (notice: Notice) => void;
  now?: () => Date;
  intervalMs?: number;
  /** On startup, more missed reminders than this become one summary notification. */
  summaryAbove?: number;
}

export interface RemindersRunner {
  /** Runs one check now (also used by tests). */
  tick(): void;
  stop(): void;
}

const pad = (n: number) => String(n).padStart(2, '0');

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "Today 14:30", "Tomorrow 09:00", "Yesterday 09:00", else "Mon 1 Dec 09:00" (local time). */
export function formatWhen(iso: string, now: Date): string {
  const d = new Date(iso);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const diff = Math.round((startOfDay(d) - startOfDay(now)) / 86_400_000);
  if (diff === 0) return `Today ${time}`;
  if (diff === 1) return `Tomorrow ${time}`;
  if (diff === -1) return `Yesterday ${time}`;
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} ${time}`;
}

/**
 * Title: `Reminder` for remindAt; for dueAt, `Overdue` when it came due before the app started
 * (missed while closed), else `Due now`. Body: the task title, plus the due time when there is one.
 */
export function noticeFor(reminder: DueReminder, task: Task, now: Date, startedAt: Date): Notice {
  const title =
    reminder.kind === 'remind' ? 'Reminder' : Date.parse(reminder.at) < startedAt.getTime() ? 'Overdue' : 'Due now';
  const body = task.dueAt ? `${task.title}\nDue ${formatWhen(task.dueAt, now)}` : task.title;
  return { title, body, taskId: task.id };
}

/**
 * Every `intervalMs` (1 min), asks core which reminders are due and not sent yet, shows them and
 * marks them sent. The first check runs immediately and also catches reminders missed while the
 * app was closed; if there are more than `summaryAbove` of those, one summary is shown instead.
 */
export function startRemindersRunner(opts: RemindersRunnerOptions): RemindersRunner {
  const now = opts.now ?? (() => new Date());
  const summaryAbove = opts.summaryAbove ?? 3;
  const startedAt = now();
  let first = true;

  const tick = () => {
    const at = now();
    const isStartup = first;
    first = false;
    let due: DueReminder[];
    try {
      due = opts.board.reminders.dueReminders(at);
    } catch (err) {
      console.error('[taskboard] reminders check failed:', err);
      return;
    }
    if (due.length === 0) return;

    const notices: Notice[] = [];
    for (const reminder of due) {
      const task = opts.board.tasks.get(reminder.taskId);
      if (task) notices.push(noticeFor(reminder, task, at, startedAt));
    }
    if (isStartup && notices.length > summaryAbove) {
      opts.show({
        title: 'Missed reminders',
        body: `${notices.length} reminders came due while TaskBoard was closed.`,
        taskId: null,
      });
    } else {
      for (const notice of notices) opts.show(notice);
    }

    for (const reminder of due) {
      try {
        opts.board.reminders.markSent(reminder.taskId, reminder.kind);
      } catch (err) {
        // The task was changed or deleted in the meantime (e.g. by Claude); the next check sorts it out.
        console.error('[taskboard] could not mark reminder as sent:', err);
      }
    }
  };

  tick();
  const timer = setInterval(tick, opts.intervalMs ?? 60_000);
  timer.unref?.();
  return { tick, stop: () => clearInterval(timer) };
}
