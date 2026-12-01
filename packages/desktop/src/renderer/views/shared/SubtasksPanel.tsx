import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS as DndCSS } from '@dnd-kit/utilities';
import { useEffect, useState } from 'react';
import type { Subtask } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { useTaskData } from '../useTaskData.js';
import { Checkbox } from './Checkbox.js';
import { Icon } from './Icon.js';

/**
 * A task's subtask checklist: add, tick, rename, one note per subtask, drag to reorder, delete.
 * Reloads when the data changes (including changes made by Claude).
 */
export function SubtasksPanel({ taskId, readOnly = false }: { taskId: string; readOnly?: boolean }) {
  const { actions, version } = useTaskData();
  const [items, setItems] = useState<Subtask[] | null>(null);
  const [draft, setDraft] = useState('');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  useEffect(() => {
    let alive = true;
    void actions.listSubtasks(taskId).then((list) => alive && setItems(list));
    return () => {
      alive = false;
    };
  }, [actions, taskId, version]);

  const add = async () => {
    const title = draft.trim();
    if (!title) return;
    if (await actions.addSubtask(taskId, title)) setDraft('');
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!items || !over || active.id === over.id) return;
    const from = items.findIndex((s) => s.id === active.id);
    const to = items.findIndex((s) => s.id === over.id);
    if (from < 0 || to < 0) return;
    setItems(arrayMove(items, from, to));
    void actions.moveSubtask(String(active.id), to);
  };

  return (
    <section className="subtasks" aria-label={t.subtasks.title}>
      {items && items.length === 0 && <p className="notes__empty">{t.subtasks.empty}</p>}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={items?.map((s) => s.id) ?? []} strategy={verticalListSortingStrategy}>
          <ul className="subtasks__list">
            {items?.map((s) => <SubtaskRow key={s.id} subtask={s} readOnly={readOnly} />)}
          </ul>
        </SortableContext>
      </DndContext>
      {!readOnly && (
        <div className="subtasks__add">
          <Icon name="plus" size={14} />
          <input
            className="subtasks__add-input"
            aria-label={t.subtasks.add}
            placeholder={t.subtasks.placeholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void add();
              }
            }}
          />
        </div>
      )}
    </section>
  );
}

function SubtaskRow({ subtask, readOnly }: { subtask: Subtask; readOnly: boolean }) {
  const { actions } = useTaskData();
  const [title, setTitle] = useState(subtask.title);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(subtask.note ?? '');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: subtask.id,
    disabled: readOnly,
  });

  useEffect(() => setTitle(subtask.title), [subtask.title]);
  useEffect(() => setNote(subtask.note ?? ''), [subtask.note]);

  const saveTitle = () => {
    const next = title.trim();
    if (!next) setTitle(subtask.title);
    else if (next !== subtask.title) void actions.updateSubtask(subtask.id, { title: next });
  };
  const saveNote = () => {
    const next = note.trim() ? note : null;
    if (next !== subtask.note) void actions.updateSubtask(subtask.id, { note: next });
  };

  return (
    <li
      ref={setNodeRef}
      style={{ transform: DndCSS.Translate.toString(transform), transition }}
      className={`subtask${subtask.done ? ' subtask--done' : ''}${isDragging ? ' subtask--dragging' : ''}`}
      data-subtask-id={subtask.id}
    >
      <div className="subtask__row">
        {!readOnly && (
          <button className="subtask__grip" aria-label={t.subtasks.drag} {...attributes} {...listeners}>
            <Icon name="grip" size={12} />
          </button>
        )}
        {readOnly ? (
          <span className={`checkbox checkbox--static${subtask.done ? ' checkbox--checked' : ''}`} aria-hidden="true">
            <Icon name="check" size={12} className="checkbox__mark" />
          </span>
        ) : (
          <Checkbox
            checked={subtask.done}
            onChange={(done) => void actions.setSubtaskDone(subtask.id, done)}
            label={subtask.done ? t.subtasks.markNotDone(subtask.title) : t.subtasks.markDone(subtask.title)}
          />
        )}
        <input
          className="subtask__title"
          aria-label={t.subtasks.rename}
          value={title}
          disabled={readOnly}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              (e.target as HTMLElement).blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setTitle(subtask.title);
              (e.target as HTMLElement).blur();
            }
          }}
        />
        <span className="subtask__tools">
          <button
            className={`icon-btn icon-btn--sm${subtask.note ? ' is-on' : ''}`}
            aria-label={t.subtasks.editNote}
            aria-expanded={noteOpen}
            onClick={() => setNoteOpen((o) => !o)}
          >
            <Icon name="note" size={14} />
          </button>
          {!readOnly && (
            <button
              className="icon-btn icon-btn--sm"
              aria-label={t.subtasks.delete}
              onClick={() => void actions.deleteSubtask(subtask.id)}
            >
              <Icon name="trash" size={14} />
            </button>
          )}
        </span>
      </div>
      {noteOpen && (
        <textarea
          className="subtask__note"
          aria-label={t.subtasks.editNote}
          placeholder={t.subtasks.notePlaceholder}
          value={note}
          rows={2}
          disabled={readOnly}
          autoFocus={!readOnly}
          onChange={(e) => setNote(e.target.value)}
          onBlur={saveNote}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              setNote(subtask.note ?? '');
              setNoteOpen(false);
            }
          }}
        />
      )}
      {!noteOpen && subtask.note && <p className="subtask__note-preview">{subtask.note}</p>}
    </li>
  );
}
