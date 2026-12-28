import type { BoardArrow, BoardPosition } from '../domains/boardLayout/model.js';
import type { BoardLayoutRepository } from '../domains/boardLayout/repository.js';
import type { Db } from './db.js';

interface BoardPositionRow {
  task_id: string | null;
  milestone_id: string | null;
  x: number;
  y: number;
}

export function toBoardPosition(r: BoardPositionRow): BoardPosition {
  return r.task_id !== null
    ? { kind: 'task', id: r.task_id, x: r.x, y: r.y }
    : { kind: 'milestone', id: r.milestone_id!, x: r.x, y: r.y };
}

interface BoardArrowRow {
  task_id: string;
  milestone_id: string;
  points: string;
}

export function toBoardArrow(r: BoardArrowRow): BoardArrow {
  return { taskId: r.task_id, milestoneId: r.milestone_id, points: JSON.parse(r.points) as BoardArrow['points'] };
}

export class SqliteBoardLayoutRepository implements BoardLayoutRepository {
  private readonly stmts;

  constructor(db: Db) {
    this.stmts = {
      list: db.prepare('SELECT * FROM board_positions ORDER BY rowid'),
      task: db.prepare(`INSERT INTO board_positions (task_id, x, y) VALUES (@id, @x, @y)
        ON CONFLICT (task_id) DO UPDATE SET x = excluded.x, y = excluded.y`),
      milestone: db.prepare(`INSERT INTO board_positions (milestone_id, x, y) VALUES (@id, @x, @y)
        ON CONFLICT (milestone_id) DO UPDATE SET x = excluded.x, y = excluded.y`),
      arrows: db.prepare('SELECT * FROM board_arrows ORDER BY rowid'),
      arrow: db.prepare(`INSERT INTO board_arrows (task_id, milestone_id, points) VALUES (?, ?, ?)
        ON CONFLICT (task_id) DO UPDATE SET milestone_id = excluded.milestone_id, points = excluded.points`),
      deleteArrow: db.prepare('DELETE FROM board_arrows WHERE task_id = ?'),
    };
  }

  list(): BoardPosition[] {
    return (this.stmts.list.all() as BoardPositionRow[]).map(toBoardPosition);
  }

  upsert({ kind, id, x, y }: BoardPosition): void {
    this.stmts[kind].run({ id, x, y });
  }

  listArrows(): BoardArrow[] {
    return (this.stmts.arrows.all() as BoardArrowRow[]).map(toBoardArrow);
  }

  upsertArrow({ taskId, milestoneId, points }: BoardArrow): void {
    this.stmts.arrow.run(taskId, milestoneId, JSON.stringify(points));
  }

  deleteArrow(taskId: string): void {
    this.stmts.deleteArrow.run(taskId);
  }
}
