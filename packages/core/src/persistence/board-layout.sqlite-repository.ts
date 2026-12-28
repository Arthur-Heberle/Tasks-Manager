import type { BoardPosition } from '../domains/boardLayout/model.js';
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

export class SqliteBoardLayoutRepository implements BoardLayoutRepository {
  private readonly stmts;

  constructor(db: Db) {
    this.stmts = {
      list: db.prepare('SELECT * FROM board_positions ORDER BY rowid'),
      task: db.prepare(`INSERT INTO board_positions (task_id, x, y) VALUES (@id, @x, @y)
        ON CONFLICT (task_id) DO UPDATE SET x = excluded.x, y = excluded.y`),
      milestone: db.prepare(`INSERT INTO board_positions (milestone_id, x, y) VALUES (@id, @x, @y)
        ON CONFLICT (milestone_id) DO UPDATE SET x = excluded.x, y = excluded.y`),
    };
  }

  list(): BoardPosition[] {
    return (this.stmts.list.all() as BoardPositionRow[]).map(toBoardPosition);
  }

  upsert({ kind, id, x, y }: BoardPosition): void {
    this.stmts[kind].run({ id, x, y });
  }
}
