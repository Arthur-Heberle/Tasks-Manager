import type { BoardPosition } from './model.js';

export interface BoardLayoutRepository {
  list(): BoardPosition[];
  /** Inserts or replaces the item's position. The item must exist. */
  upsert(position: BoardPosition): void;
}
