# Domain: blackboard (the "Board" view)

## Purpose
A literal blackboard: every task and milestone floats where the user puts it, with a chalk arrow from each task to its
milestone. Third dashboard of the [views](views.md) framework, id `blackboard`, tab name **Board**. (The Kanban was
called Board before 1.8.0 and keeps the id `board`, so a saved `lastView` still opens it.)

## Behaviour
- **Contents**: all non-archived tasks (done ones struck through) and all milestones.
- **Add a task**: double-click empty board. A blank card opens there; Enter, or clicking away with text, saves; Esc or
  an empty title cancels. To do, default due date, category = the single selected chip, else Tasks. If the current filter
  or search hides the new task, a toast says so.
- **Move**: drag a card or milestone. Ctrl+click adds to the selection, Shift+drag selects everything the box touches,
  and dragging one selected item moves them all. Esc, or selecting an arrow, clears the selection.
- **Delete** (1.10.0): the Delete key archives the selected tasks (toast with Undo; they keep their spot) and deletes the
  selected milestones after one confirm (no Undo; Cancel keeps everything, tasks included). Same rule as the Roadmap.
  Ignored while typing, in a dialog or with a task open. With an arrow selected it only removes the highlighted dot.
- **Finished milestones** show a check mark and a struck-through, dimmed title (see [milestones](milestones.md)).
- **Open**: click a card for the detail drawer, a milestone for its dialog. "New milestone" creates one.
- **Arrows**: drag the chalk dot under a card onto a milestone to link (replaces the old link; the milestone follow rule
  in [milestones](milestones.md) applies).
- **Shaping arrows** (1.9.0): drag an arrow anywhere to bend it there; each drag on the line adds a point, dragging a
  point's dot moves it. The dot last created or touched is highlighted with its own ×: that, the Delete key or a
  double-click removes it. Without points the arrow has its automatic curve. Clicking an arrow selects it: it shows its
  dots and an **Unlink** button, with Undo. Esc or a click elsewhere deselects. Removing or changing the link resets the
  shape (1.9.1); only Undo brings it back. The shape stretches and turns with the two items; the ends attach to their edges by themselves.
  Linking to another milestone starts with the automatic curve.
- **Canvas**: endless. Drag empty space to pan; wheel, pinch or − / % / + to zoom at the pointer (25%–200%); "Show all" fits everything. Saved in `settings.blackboardViewport`. The first open fits everything.
- **Filter**: its own chips (`settings.blackboardCategoryFilter`) plus the header search, for tasks and milestones. A
  milestone stays visible while a visible task links to it, so no visible task loses its arrow.
- **Items without a position** (first open, or created elsewhere, e.g. by Claude) get one and it is saved. First open:
  one cluster per milestone, two per row, unlinked tasks in a grid beside them. Later: a linked task takes the free spot
  nearest its milestone, anything else the one nearest the centre of the view. Placed items never move by themselves.
- **Look**: dark slate in both themes, wooden frame, milestones in Caveat (handwriting). Task cards are the shared
  `TaskCard` and follow the theme.

## Implementation (`renderer/views/blackboard/`)
- Canvas: [React Flow](https://reactflow.dev) (`@xyflow/react` 13, MIT, bundled). Its credit link stays visible.
- `BlackboardView.tsx` (data ↔ canvas), `nodes.tsx` (task, milestone, blank card), `ChalkArrow.tsx`.
- Pure helpers: `placement.ts` (automatic positions) and `arrow.ts` (arrow curves; the automatic bend comes from the task
  id, so it is stable).
- The canvas lifts a selected item and its arrows (z-index 1000 and up): the dots and the × must stay above that, or the
  line covers its own dots.
- A move shows at once and stays "pending" until the refreshed data arrives; a refresh during a drag never moves the
  dragged card.
- Panning sends no browser scroll event, so the view dispatches one: the notes flyout uses it to follow its card.
- jsdom has no layout, so tests cover everything except real dragging, panning and zooming. Check those in the app
  with `TASKBOARD_DB` pointing at a scratch database.

## Depends on
- [views](views.md), [board-layout](board-layout.md), milestones

## Out of scope
- Positions through MCP, a "tidy up" button, resizing cards, free drawing, notes that are not tasks.
