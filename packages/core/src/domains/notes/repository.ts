import type { Note } from './model.js';

export interface NoteRepository {
  get(id: string): Note | null;
  /** Oldest first. */
  listForTask(taskId: string): Note[];
  insert(note: Note): void;
  update(note: Note): void;
  delete(id: string): void;
}
