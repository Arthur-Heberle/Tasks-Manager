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
