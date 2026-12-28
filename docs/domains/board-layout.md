# Domain: board-layout

## Purpose
Remembers where each task and milestone sits on the [Board](blackboard.md) (the free-form blackboard).

## Responsibilities
- Save and list the positions of tasks and milestones.
- Create a task directly at a spot.

## Out of scope
- Choosing a position for items that have none (the view does it, see [blackboard](blackboard.md)).
- Pan, zoom and filter (desktop settings).

## Data / model
Table `board_positions` (migration 004). A row belongs to exactly one task **or** one milestone.

| Field | Type | Notes |
|---|---|---|
| task_id | string \| null | references [tasks](tasks.md), unique, deleted with the task (purge) |
| milestone_id | string \| null | references [milestones](milestones.md), unique, deleted with the milestone |
| x, y | number | top-left corner, in board pixels at 100% zoom |

In code: `BoardPosition = { kind: 'task' | 'milestone', id, x, y }`.

## Public contract (`BoardLayoutService`)
- `list() → BoardPosition[]` (archived tasks included)
- `set(positions) → void`: all or nothing. Items that no longer exist are ignored.
- `createTaskAt(input, { x, y }) → Task`: task and position in **one transaction**, so a refresh in between can't see
  the task without its position and place it somewhere else.

Repository interface: `BoardLayoutRepository`.

## Depends on
- tasks, milestones

## Used by
- blackboard view, JSON export (`boardPositions`)

## Acceptance criteria
- Moving an item never changes the item itself (`updatedAt` stays, so "sort by Updated" is not affected).
- Archiving keeps the position; a restored task returns to its spot.
- Positions that are not finite numbers are rejected and nothing is saved.

## Decisions
- Positions live in the database, not in `settings.json`: they are deleted with their item, backed up and exported.
- Not exposed through MCP.
