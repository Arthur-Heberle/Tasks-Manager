import type { BoardArrow, BoardPosition } from './model.js';

export interface BoardLayoutRepository {
  list(): BoardPosition[];
  /** Inserts or replaces the item's position. The item must exist. */
  upsert(position: BoardPosition): void;
  listArrows(): BoardArrow[];
  /** Inserts or replaces the shape of the task's arrow. The task and milestone must exist. */
  upsertArrow(arrow: BoardArrow): void;
  deleteArrow(taskId: string): void;
}
