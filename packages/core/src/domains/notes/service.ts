import { NotFoundError, ValidationError } from '../../shared/errors.js';
import type { Runtime } from '../../shared/runtime.js';
import type { TaskRepository } from '../tasks/repository.js';
import { NOTE_AUTHORS, type Note, type NoteAuthor } from './model.js';
import type { NoteRepository } from './repository.js';

export class NoteService {
  constructor(
    private readonly notes: NoteRepository,
    private readonly tasks: TaskRepository,
    private readonly rt: Runtime,
  ) {}

  add(taskId: string, body: string, author: NoteAuthor): Note {
    const text = this.validBody(body);
    if (!NOTE_AUTHORS.includes(author)) throw new ValidationError(`Invalid author: ${String(author)}`);
    return this.rt.tx.run(() => {
      if (!this.tasks.get(taskId)) throw new NotFoundError('Task', taskId);
      const note: Note = {
        id: this.rt.newId(),
        taskId,
        body: text,
        author,
        createdAt: this.rt.now().toISOString(),
        updatedAt: null,
      };
      this.notes.insert(note);
      return note;
    });
  }

  /** Oldest first. */
  listForTask(taskId: string): Note[] {
    return this.notes.listForTask(taskId);
  }

  update(noteId: string, body: string): Note {
    const text = this.validBody(body);
    return this.rt.tx.run(() => {
      const note = this.notes.get(noteId);
      if (!note) throw new NotFoundError('Note', noteId);
      const next: Note = { ...note, body: text, updatedAt: this.rt.now().toISOString() };
      this.notes.update(next);
      return next;
    });
  }

  delete(noteId: string): void {
    this.rt.tx.run(() => {
      if (!this.notes.get(noteId)) throw new NotFoundError('Note', noteId);
      this.notes.delete(noteId);
    });
  }

  private validBody(body: string): string {
    if (typeof body !== 'string' || body.trim() === '') {
      throw new ValidationError('Note body is required');
    }
    return body;
  }
}
