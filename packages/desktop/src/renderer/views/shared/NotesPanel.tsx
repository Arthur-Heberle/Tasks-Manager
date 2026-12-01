import { useEffect, useRef, useState } from 'react';
import type { Note } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { useTaskData } from '../useTaskData.js';
import { formatStamp } from './dates.js';
import { useConfirm } from './Dialog.js';
import { Icon } from './Icon.js';
import { MarkdownEditor, MarkdownView } from './Markdown.js';

/** A task's notes (oldest first), with add / edit / delete. Reloads when the data changes. */
export function NotesPanel({ taskId, compact = false }: { taskId: string; compact?: boolean }) {
  const { actions, version } = useTaskData();
  const confirm = useConfirm();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    let alive = true;
    void actions.listNotes(taskId).then((list) => alive && setNotes(list));
    return () => {
      alive = false;
    };
  }, [actions, taskId, version]);

  const add = async () => {
    if (!draft.trim()) return;
    const note = await actions.addNote(taskId, draft);
    if (note) {
      setDraft('');
      requestAnimationFrame(() => listRef.current?.lastElementChild?.scrollIntoView?.({ block: 'nearest' }));
    }
  };

  return (
    <section className={`notes${compact ? ' notes--compact' : ''}`} aria-label={t.notes.title}>
      {notes && notes.length === 0 && <p className="notes__empty">{t.notes.empty}</p>}
      <ol className="notes__list" ref={listRef}>
        {notes?.map((note) => (
          <li key={note.id} className="note">
            <div className="note__head">
              <span className={`note__author note__author--${note.author}`}>{t.notes[note.author]}</span>
              <span className="note__time">
                {formatStamp(note.createdAt)}
                {note.updatedAt && ` · ${t.notes.edited}`}
              </span>
              {editing !== note.id && (
                <span className="note__tools">
                  <button className="icon-btn icon-btn--sm" aria-label={t.notes.edit} onClick={() => setEditing(note.id)}>
                    <Icon name="edit" size={14} />
                  </button>
                  <button
                    className="icon-btn icon-btn--sm"
                    aria-label={t.notes.delete}
                    onClick={async () => {
                      if (await confirm(t.notes.deleteConfirm, { confirmLabel: t.delete, danger: true })) {
                        await actions.deleteNote(note.id);
                      }
                    }}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </span>
              )}
            </div>
            {editing === note.id ? (
              <MarkdownEditor
                label={t.notes.edit}
                initial={note.body}
                onCancel={() => setEditing(null)}
                onSave={async (body) => {
                  if (!body.trim()) return;
                  if (await actions.updateNote(note.id, body)) setEditing(null);
                }}
              />
            ) : (
              <MarkdownView source={note.body} className="note__body" />
            )}
          </li>
        ))}
      </ol>
      <div className="notes__add">
        <textarea
          aria-label={t.notes.add}
          placeholder={t.notes.placeholder}
          value={draft}
          rows={compact ? 2 : 3}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.ctrlKey) {
              e.preventDefault();
              void add();
            }
          }}
        />
        <button className="btn btn--primary btn--sm" disabled={!draft.trim()} onClick={() => void add()}>
          {t.notes.add}
        </button>
      </div>
    </section>
  );
}
