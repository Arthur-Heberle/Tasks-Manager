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
- A reminder never fires twice.
- Done tasks never notify.
- Clicking a notification opens the task in the main window.

## Open questions
- Notify at `due_at` as well as at `remind_at`, or only at `remind_at`?
- On startup, should reminders missed while the app was closed be shown?
- If `remind_at` changes after a reminder was sent, should it fire again?
