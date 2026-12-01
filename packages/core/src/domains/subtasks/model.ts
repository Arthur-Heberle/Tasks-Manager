/** A checklist item inside a task. It has one optional note, but no description. */
export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  /** Optional free text (markdown). */
  note: string | null;
  done: boolean;
  /** Order inside its task (0 = first). */
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateSubtaskPatch {
  title?: string;
  note?: string | null;
}

export interface SubtaskCount {
  done: number;
  total: number;
}
