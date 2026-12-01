# Domain: reminders

## Purpose
Decide which tasks should trigger a Windows notification, and fire them while the desktop
app is running.

## Responsibilities
- **Core (pure):** given the current time and the tasks, return which reminders are due and
  have not been sent yet.
- **Desktop runner:** every minute, ask core for due reminders, show a Windows
  `Notification`, and mark them as sent.

## Out of scope
- Sending reminders while the app is closed. That is not supported, by design.

## Data / model
- Uses `remind_at` and `due_at` from [tasks](tasks.md).
- Needs a record of which reminders were already sent (e.g. `reminder_sent_at` on the task or a
  separate table, decided in persistence).

## Public contract (`ReminderService`)
- `dueReminders(now) → { taskId, kind: 'remind' | 'due' }[]`
- `markSent(taskId, kind) → void`

## Depends on
- tasks

## Used by
- desktop-shell (runner + notifications)

## Acceptance criteria
- Pure logic is unit-tested with fixed clocks.
- A reminder never fires twice for the same time.
- Done tasks and archived tasks never notify.
- Both `remind_at` and `due_at` notify (kind `remind` and `due`).
- Reminders that came due while the app was closed are shown on startup.
- Changing `remind_at` (or `due_at`) resets that reminder's sent state, so it fires again at
  the new time.
- Clicking a notification opens the task in the main window.

## Decisions
- Notify at both `remind_at` and `due_at`.
- Missed reminders are shown on startup.
- Changing the time re-arms the reminder.
- (Session 3) Titles: `Reminder` (remind), `Due now` (due reached while running), `Overdue` (due missed
  while closed). Body: task title plus the due time. Clicking opens the task's drawer in the main window.
- (Session 3) On startup, more than 3 missed reminders become one summary notification ("N reminders came
  due while TaskBoard was closed"), and all are marked sent. While running, each gets its own notification.
- The runner is `packages/desktop/src/main/reminders-runner.ts` (checks on startup, then every minute).
