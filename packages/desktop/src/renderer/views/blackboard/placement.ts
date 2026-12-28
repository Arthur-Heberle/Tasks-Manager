import type { BoardPoint, BoardPosition } from '../../../shared/api.js';

/** Card width on the board (also in styles.css, `.bb-task`). */
export const CARD_WIDTH = 240;
/** Typical card height: only used to keep automatically placed cards apart. */
export const CARD_HEIGHT = 110;
/** Distance between automatically placed cards. */
export const CELL = { x: 290, y: 175 } as const;
/** Milestone clusters per row on first open. */
const CLUSTERS_PER_ROW = 2;

export interface PlaceableTask {
  id: string;
  milestoneId: string | null;
}

/**
 * Positions for the items that have none; items already placed are never moved.
 * Nothing placed yet: one cluster per milestone (in the given order) with its tasks around it, then the
 * unlinked tasks in a grid beside them. Later: a linked task goes to the free spot nearest its milestone,
 * anything else to the one nearest `center` (what the user is looking at).
 */
export function placeMissing(
  tasks: readonly PlaceableTask[],
  milestones: readonly { id: string }[],
  placed: readonly BoardPosition[],
  center: BoardPoint,
): BoardPosition[] {
  const at = new Map(placed.map((p) => [`${p.kind}:${p.id}`, p]));
  const taken: BoardPoint[] = [
    ...tasks.flatMap((t) => at.get(`task:${t.id}`) ?? []),
    ...milestones.flatMap((m) => at.get(`milestone:${m.id}`) ?? []),
  ];
  const firstOpen = taken.length === 0;
  const out: BoardPosition[] = [];
  const put = (kind: BoardPosition['kind'], id: string, p: BoardPoint) => {
    const position = { kind, id, x: Math.round(p.x), y: Math.round(p.y) };
    at.set(`${kind}:${id}`, position);
    taken.push(position);
    out.push(position);
  };

  const newMilestones = milestones.filter((m) => !at.has(`milestone:${m.id}`));
  if (firstOpen) {
    let x = 0;
    let y = 0;
    let rowRings = 0;
    newMilestones.forEach((m, i) => {
      if (i > 0 && i % CLUSTERS_PER_ROW === 0) {
        x = 0;
        y += (2 * rowRings + 1) * CELL.y;
        rowRings = 0;
      }
      const count = tasks.filter((t) => t.milestoneId === m.id).length;
      // Rings of cells around the milestone needed for its tasks: 8, 24, 48…
      const rings = Math.ceil((Math.sqrt(count + 1) - 1) / 2);
      put('milestone', m.id, { x: x + rings * CELL.x, y: y + rings * CELL.y });
      x += (2 * rings + 1) * CELL.x;
      rowRings = Math.max(rowRings, rings);
    });
  } else {
    for (const m of newMilestones) put('milestone', m.id, nearestFree(centered(center), taken));
  }

  const missing = tasks.filter((t) => !at.has(`task:${t.id}`));
  const unlinked: PlaceableTask[] = [];
  for (const task of missing) {
    const milestone = task.milestoneId ? at.get(`milestone:${task.milestoneId}`) : undefined;
    if (milestone) put('task', task.id, nearestFree(milestone, taken));
    else unlinked.push(task);
  }

  if (firstOpen) {
    const left = taken.length ? Math.max(...taken.map((p) => p.x)) + CELL.x * 1.5 : 0;
    const columns = Math.max(1, Math.ceil(Math.sqrt(unlinked.length)));
    unlinked.forEach((task, i) =>
      put('task', task.id, { x: left + (i % columns) * CELL.x, y: Math.floor(i / columns) * CELL.y }),
    );
  } else {
    for (const task of unlinked) put('task', task.id, nearestFree(centered(center), taken));
  }
  return out;
}

/** Top-left corner that centres a card on `p`. */
export function centered(p: BoardPoint): BoardPoint {
  return { x: p.x - CARD_WIDTH / 2, y: p.y - CARD_HEIGHT / 2 };
}

/** The free cell nearest `anchor`, on a grid that starts at `anchor` itself. */
function nearestFree(anchor: BoardPoint, taken: readonly BoardPoint[]): BoardPoint {
  for (let ring = 0; ; ring++) {
    const cells: BoardPoint[] = [];
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) === ring) cells.push({ x: i * CELL.x, y: j * CELL.y });
      }
    }
    cells.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
    for (const c of cells) {
      const spot = { x: anchor.x + c.x, y: anchor.y + c.y };
      if (!taken.some((p) => overlaps(p, spot))) return spot;
    }
  }
}

/** Whether two cards at these corners would touch (with a small gap). */
export function overlaps(a: BoardPoint, b: BoardPoint): boolean {
  const gap = 20;
  return Math.abs(a.x - b.x) < CARD_WIDTH + gap && Math.abs(a.y - b.y) < CARD_HEIGHT + gap;
}
