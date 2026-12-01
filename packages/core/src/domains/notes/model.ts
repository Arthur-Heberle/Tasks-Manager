export const NOTE_AUTHORS = ['me', 'claude'] as const;
export type NoteAuthor = (typeof NOTE_AUTHORS)[number];

export interface Note {
  id: string;
  taskId: string;
  /** Markdown, non-empty. */
  body: string;
  author: NoteAuthor;
  createdAt: string;
  /** Set when the note is edited. */
  updatedAt: string | null;
}
