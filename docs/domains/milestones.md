# Domain: milestones

## Purpose
Dated markers on the [roadmap](views.md) (e.g. "Exam week", "v1.0") that group tasks into phases.

## Responsibilities
- Create, list, edit and delete milestones.
- Tasks link to at most one milestone (`tasks.milestone_id`, see [tasks](tasks.md)).
- Keep a milestone at or after its linked tasks (see Decisions).
- Tell which milestones are done (all their linked tasks are).

## Out of scope
- Moving tasks when a milestone moves (it never does).
- Showing milestones on the Kanban.

## Data / model
| Field | Type | Notes |
|---|---|---|
| id | string (UUID) | |
| title | string | required, non-empty |
| description | string \| null | markdown; empty is stored as null |
| date | ISO datetime | required. The UI saves 09:00 local time on the picked day, like task due dates |
| category_id | string | references [categories](categories.md). Defaults to the **Tasks** category |
| created_at, updated_at | ISO datetime | |

## Public contract (`MilestoneService`)
- `create({ title, date, description?, categoryId? }) → Milestone`
- `get(id) → Milestone | null`
- `list() → Milestone[]` (by date)
- `update(id, patch) → Milestone` (does not move tasks)
- `delete(id) → void` (unlinks its tasks; the tasks stay)

Related, in `TaskService`: `create/update` with `milestoneId`, `list({ milestoneId })`, and
`shiftDates({ taskIds, milestoneIds }, days)`.

`doneMilestoneIds(tasks) → Set<id>` (`done.ts`, pure; the renderer imports it from `@taskboard/core/milestones`). Pass
the archived tasks too.

Repository interface: `MilestoneRepository`.

## Depends on
- categories

## Used by
- tasks (link + follow rule), views (roadmap, [blackboard](blackboard.md), detail drawer milestone field), board-layout, mcp

## Acceptance criteria
- Deleting a milestone unlinks its tasks; the tasks are not deleted or changed otherwise.
- Deleting a category moves its milestones to the **Tasks** category.
- Moving a milestone does not move its tasks.
- When a linked task's due date ends up **after** its milestone (drag, drawer, MCP, linking), the
  milestone moves to that task's due date.

- A milestone is **done** when it has at least one linked task and all of them are done. Reopening a task, or linking an
  unfinished one, makes it not done again. Done tasks still count once archived; unfinished archived tasks don't.

## Decisions
- Done is automatic only and never stored: there is no way to tick a milestone by hand (1.10.0). It shows as a check mark
  with the title struck through on the Board, the Roadmap (marker, panel, task chips), and as `done` in MCP.
- One milestone per task.
- Milestones are created and edited in the Roadmap and Board views and through MCP.
