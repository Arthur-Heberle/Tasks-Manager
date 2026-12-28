import { describe, expect, it } from 'vitest';
import type { BoardPosition } from '../../../shared/api.js';
import { chalkArrow, edgePoint } from './arrow.js';
import { CELL, overlaps, placeMissing } from './placement.js';

const task = (id: string, milestoneId: string | null = null) => ({ id, milestoneId });
const many = (n: number, prefix: string, milestoneId: string | null = null) =>
  Array.from({ length: n }, (_, i) => task(`${prefix}${i}`, milestoneId));

function expectNoOverlap(list: readonly BoardPosition[]) {
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => expect(overlaps(a, b), `${a.id} / ${b.id}`).toBe(false)));
}

describe('placeMissing', () => {
  it('first open: places everything once, without overlaps, tasks in rings around their own milestone', () => {
    const milestones = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    const tasks = [...many(10, 'a', 'a'), ...many(3, 'b', 'b'), ...many(30, 'd', 'd'), ...many(7, 'free')];
    const out = placeMissing(tasks, milestones, [], { x: 0, y: 0 });
    expect(out).toHaveLength(54);
    expectNoOverlap(out);
    const pos = (kind: string, id: string) => out.find((p) => p.kind === kind && p.id === id)!;
    // 10 tasks need 2 rings, 3 need 1, 30 need 3: nobody spills into another milestone's cluster.
    const rings: Record<string, number> = { a: 2, b: 1, d: 3 };
    for (const t of tasks.filter((x) => x.milestoneId)) {
      const [p, m] = [pos('task', t.id), pos('milestone', t.milestoneId!)];
      expect(Math.abs(p.x - m.x) / CELL.x).toBeLessThanOrEqual(rings[t.milestoneId!]!);
      expect(Math.abs(p.y - m.y) / CELL.y).toBeLessThanOrEqual(rings[t.milestoneId!]!);
    }
  });

  it('later: never returns placed items; a linked task lands next to its milestone, others near the view', () => {
    const placed: BoardPosition[] = [
      { kind: 'milestone', id: 'm', x: 5000, y: 5000 },
      { kind: 'task', id: 'old', x: 0, y: 0 },
    ];
    const out = placeMissing([task('old'), task('linked', 'm'), task('free')], [{ id: 'm' }], placed, { x: 0, y: 0 });
    expect(out.map((p) => p.id).sort()).toEqual(['free', 'linked']);
    const linked = out.find((p) => p.id === 'linked')!;
    expect(Math.hypot(linked.x - 5000, linked.y - 5000)).toBeLessThanOrEqual(Math.hypot(CELL.x, CELL.y));
    const free = out.find((p) => p.id === 'free')!;
    expect(Math.hypot(free.x, free.y)).toBeLessThan(500);
    expectNoOverlap([...placed, ...out]);
  });

  it('a link to an unknown milestone counts as unlinked; nothing missing gives nothing', () => {
    expect(placeMissing([task('x', 'gone')], [], [], { x: 0, y: 0 })).toHaveLength(1);
    expect(placeMissing([task('x')], [], [{ kind: 'task', id: 'x', x: 1, y: 1 }], { x: 0, y: 0 })).toEqual([]);
  });
});

describe('chalkArrow', () => {
  const from = { x: 0, y: 0, width: 240, height: 100 };
  const to = { x: 600, y: 300, width: 200, height: 80 };

  it('is stable per task and differs between tasks', () => {
    expect(chalkArrow(from, to, 'one')).toEqual(chalkArrow(from, to, 'one'));
    expect(chalkArrow(from, to, 'one').line).not.toBe(chalkArrow(from, to, 'two').line);
  });

  it('starts at the card edge and ends just outside the milestone', () => {
    const [x0, y0, , , x1, y1] = chalkArrow(from, to, 'one').line.match(/-?[\d.]+/g)!.map(Number) as number[];
    expect(x0! > 239 || y0! > 99).toBe(true);
    expect(x1! < 600 || y1! < 300).toBe(true);
    expect(Math.hypot(Math.max(600 - x1!, 0), Math.max(300 - y1!, 0))).toBeLessThan(10);
  });

  it('never yields NaN when the boxes are on top of each other', () => {
    const { line, head } = chalkArrow(from, from, 'x');
    expect(line + head).not.toMatch(/NaN|Infinity/);
    expect(edgePoint(from, { x: 120, y: 50 })).toEqual({ x: 120, y: 100 });
  });
});
