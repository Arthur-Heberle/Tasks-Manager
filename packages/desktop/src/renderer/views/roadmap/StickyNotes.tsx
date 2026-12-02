import { useEffect, useRef, useState } from 'react';
import type { Note } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { formatStamp } from '../shared/dates.js';
import { useConfirm } from '../shared/Dialog.js';
import { Icon } from '../shared/Icon.js';
import { MarkdownView } from '../shared/Markdown.js';
import { useTaskData } from '../useTaskData.js';

/**
 * A task's notes as sticky notes pinned on top of its Roadmap card. The latest note is always visible
 * (clamped); hovering opens the stack: every note in full (newest first) with Edit / Delete. `adding`
 * shows a blank sticky note to write a new one (from the card's note button).
 */
export function StickyNotes({
  taskId,
  count,
  adding,
  onAddDone,
}: {
  taskId: string;
  count: number;
  adding: boolean;
  onAddDone: () => void;
}) {
  const { actions, version } = useTaskData();
  const confirm = useConfirm();
  const [notes, setNotes] = useState<Note[]>([]);
  const [hover, setHover] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Only tasks with notes (or while adding one) load them; reload on every data change.
  useEffect(() => {
    if (count === 0 && !adding) {
      setNotes([]);
      return;
    }
    let alive = true;
    void actions.listNotes(taskId).then((list) => alive && setNotes(list));
    return () => {
      alive = false;
    };
  }, [actions, taskId, version, count, adding]);

  // A click outside closes the new-note sticky (an unsaved draft is discarded).
  useEffect(() => {
    if (!adding) return;
    rootRef.current?.querySelector('textarea')?.focus();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element;
      if (rootRef.current?.contains(target) || target.closest?.('.modal-backdrop')) return;
      onAddDone();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [adding, onAddDone]);

  const newestFirst = [...notes].reverse();
  const latest = newestFirst[0];
  const open = hover || editing !== null;
  if (!latest && !adding) return null;

  return (
    <div
      ref={rootRef}
      className={`rm-sticky${open ? ' is-open' : ''}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {adding ? (
        <div className="sticky sticky--new" role="group" aria-label={t.notes.add}>
          <NoteField
            initial=""
            label={t.notes.add}
            placeholder={t.notes.placeholder}
            saveLabel={t.notes.add}
            onCancel={onAddDone}
            onSave={async (body) => {
              if (await actions.addNote(taskId, body)) onAddDone();
            }}
          />
        </div>
      ) : (
        latest && (
          <div className="sticky sticky--peek" aria-label={t.roadmap.latestNote}>
            <MarkdownView source={latest.body} className="sticky__body" />
            <span className="sticky__foot">
              {t.notes[latest.author]} · {formatStamp(latest.createdAt)}
            </span>
            {notes.length > 1 && <span className="sticky__more">+{notes.length - 1}</span>}
          </div>
        )
      )}

      {open && !adding && notes.length > 0 && (
        <ol className="rm-sticky__stack" aria-label={t.notes.title}>
          {newestFirst.map((note) => (
            <li key={note.id} className="sticky">
              {editing === note.id ? (
                <NoteField
                  initial={note.body}
                  label={t.notes.edit}
                  saveLabel={t.drawer.save}
                  onCancel={() => setEditing(null)}
                  onSave={async (body) => {
                    if (await actions.updateNote(note.id, body)) setEditing(null);
                  }}
                />
              ) : (
                <MarkdownView source={note.body} className="sticky__body" />
              )}
              <div className="sticky__foot">
                <span>
                  {t.notes[note.author]} · {formatStamp(note.createdAt)}
                  {note.updatedAt && ` · ${t.notes.edited}`}
                </span>
                {editing !== note.id && (
                  <span className="sticky__tools">
                    <button className="icon-btn icon-btn--sm" aria-label={t.notes.edit} onClick={() => setEditing(note.id)}>
                      <Icon name="edit" size={13} />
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
                      <Icon name="trash" size={13} />
                    </button>
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * One plain text field for a note (no markdown preview). Ctrl+Enter saves, Esc cancels.
 */
function NoteField({
  initial,
  label,
  placeholder,
  saveLabel,
  onSave,
  onCancel,
}: {
  initial: string;
  label: string;
  placeholder?: string;
  saveLabel: string;
  onSave: (body: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const save = () => text.trim() && onSave(text);
  return (
    <div className="sticky__field">
      <textarea
        ref={ref}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        rows={3}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && e.ctrlKey) {
            e.preventDefault();
            save();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      <div className="sticky__actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={onCancel}>
          {t.drawer.cancel}
        </button>
        <button type="button" className="btn btn--primary btn--sm" disabled={!text.trim()} onClick={save}>
          {saveLabel}
        </button>
      </div>
    </div>
  );
}
