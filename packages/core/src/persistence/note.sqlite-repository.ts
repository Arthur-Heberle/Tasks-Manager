import type { Note } from '../domains/notes/model.js';
import type { NoteRepository } from '../domains/notes/repository.js';
import type { Db } from './db.js';

interface NoteRow {
  id: string;
  task_id: string;
  body: string;
  author: string;
  created_at: string;
  updated_at: string | null;
}

export function toNote(r: NoteRow): Note {
  return {
    id: r.id,
    taskId: r.task_id,
    body: r.body,
    author: r.author as Note['author'],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class SqliteNoteRepository implements NoteRepository {
  private readonly stmts;

  constructor(db: Db) {
    this.stmts = {
      get: db.prepare('SELECT * FROM task_notes WHERE id = ?'),
      listForTask: db.prepare('SELECT * FROM task_notes WHERE task_id = ? ORDER BY created_at, rowid'),
      insert: db.prepare(`INSERT INTO task_notes (id, task_id, body, author, created_at, updated_at)
        VALUES (@id, @task_id, @body, @author, @created_at, @updated_at)`),
      update: db.prepare('UPDATE task_notes SET body = @body, updated_at = @updated_at WHERE id = @id'),
      delete: db.prepare('DELETE FROM task_notes WHERE id = ?'),
    };
  }

  get(id: string): Note | null {
    const row = this.stmts.get.get(id) as NoteRow | undefined;
    return row ? toNote(row) : null;
  }

  listForTask(taskId: string): Note[] {
    return (this.stmts.listForTask.all(taskId) as NoteRow[]).map(toNote);
  }

  insert(n: Note): void {
    this.stmts.insert.run({
      id: n.id,
      task_id: n.taskId,
      body: n.body,
      author: n.author,
      created_at: n.createdAt,
      updated_at: n.updatedAt,
    });
  }

  update(n: Note): void {
    this.stmts.update.run({ id: n.id, body: n.body, updated_at: n.updatedAt });
  }

  delete(id: string): void {
    this.stmts.delete.run(id);
  }
}
