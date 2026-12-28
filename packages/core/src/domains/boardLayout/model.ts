export const BOARD_ITEM_KINDS = ['task', 'milestone'] as const;
export type BoardItemKind = (typeof BOARD_ITEM_KINDS)[number];

export interface BoardPoint {
  x: number;
  y: number;
}

/** Top-left corner of a task or milestone on the Board (the endless blackboard), in board pixels. */
export interface BoardPosition extends BoardPoint {
  kind: BoardItemKind;
  /** Task or milestone id, depending on `kind`. */
  id: string;
}

/**
 * The hand-made shape of the arrow from a task to its milestone: the points it passes through, in order.
 * Points are relative to the line between the two items (x along it, y across it), so the shape follows them
 * when they move. Only valid while the task is linked to that milestone.
 */
export interface BoardArrow {
  taskId: string;
  milestoneId: string;
  points: BoardPoint[];
}
