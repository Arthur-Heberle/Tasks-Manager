# Domain: subtasks

## Purpose
A checklist inside a task. It splits the task into small steps that you tick off one by one.

## Responsibilities
- Add, list, rename, reorder, tick/untick and delete the subtasks of a task.
- One optional **note** per subtask (free text). Subtasks have **no description**.
- Keep the parent task's status in sync with its checklist (see Decisions).

## Out of scope
- Nested subtasks (a subtask can't have subtasks).
- Dates, priority or category on a subtask.

## Data / model
| Field | Type | Notes |
|---|---|---|
| id | string (UUID) | |
| task_id | string | references tasks (`ON DELETE CASCADE`) |
| title | string | required, non-empty |
| note | string \| null | optional; an empty note is stored as null |
| done | boolean | default false |
| position | number | order inside the task (0 = first). New subtasks go to the bottom |
| created_at, updated_at | ISO datetime | |

## Public contract (`SubtaskService`)
- `add(taskId, title) → Subtask`
- `get(id) → Subtask | null`
- `listForTask(taskId) → Subtask[]` (by position)
- `countsByTask() → Record<taskId, { done, total }>`
- `update(id, { title?, note? }) → Subtask`
- `setDone(id, done) → Subtask` (applies the auto-complete rules)
- `move(id, position) → Subtask`
- `delete(id) → void` (renumbers the rest)

Repository interface: `SubtaskRepository`.

## Depends on
- tasks (the task must exist; complete/uncomplete come from `TaskService`)

## Used by
- views (detail drawer checklist, card counter), widget (counter), mcp, roadmap (inline expand)

## Acceptance criteria
- Ticking the **last open** subtask completes the task.
- Unticking a subtask of a **done** task moves the task back to **Doing** (like unchecking the task).
- Unticking on a task that is not done leaves its status unchanged.
- Purging a task deletes its subtasks. Archiving keeps them.
- An empty title is rejected with a clear error.

## Decisions
- One note field per subtask (not a notes history).
- Card / widget counter shows `done/total` (e.g. `2/5`), only when the task has subtasks.
