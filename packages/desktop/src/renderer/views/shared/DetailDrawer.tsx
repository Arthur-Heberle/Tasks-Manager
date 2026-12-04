import { useEffect, useRef, useState } from 'react';
import type { Priority, Task, TaskStatus } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { undoArchiveToast, useToast } from '../../app/toast.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';
import {
  dateInputFromIso,
  dateTimeInputFromIso,
  dueFromDateInput,
  formatDay,
  formatStamp,
  isoFromDateTimeInput,
} from './dates.js';
import { Icon } from './Icon.js';
import { MarkdownEditor, MarkdownView } from './Markdown.js';
import { NotesPanel } from './NotesPanel.js';
import { SubtasksPanel } from './SubtasksPanel.js';

const STATUSES: TaskStatus[] = ['todo', 'doing', 'done'];
const PRIORITIES: Priority[] = ['low', 'med', 'high'];

/** Side drawer with every field of the open task plus its notes. Esc closes it. */
export function DetailDrawer() {
  const { openTaskId, closeTask } = useViewState();
  const { tasks, archived, status } = useTaskData();
  const task = openTaskId ? (tasks.find((x) => x.id === openTaskId) ?? archived.find((x) => x.id === openTaskId)) : undefined;

  // The task disappeared (purged here or by Claude): close.
  useEffect(() => {
    if (openTaskId && status === 'ready' && !task) closeTask();
  }, [openTaskId, status, task, closeTask]);

  if (!task) return null;
  return <DrawerBody key={task.id} task={task} onClose={closeTask} />;
}

function DrawerBody({ task, onClose }: { task: Task; onClose: () => void }) {
  const { categories, milestones, actions } = useTaskData();
  const showToast = useToast();
  const [title, setTitle] = useState(task.title);
  const [editingDescription, setEditingDescription] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const isArchived = task.archivedAt !== null;

  // Keep the title field in sync when the task changes elsewhere (e.g. Claude renamed it).
  useEffect(() => setTitle(task.title), [task.title]);

  // Esc closes the drawer wherever focus is. Inner editors and dialogs stop their own Esc first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    const input = panelRef.current?.querySelector<HTMLTextAreaElement>('.drawer__title-input');
    input?.focus();
    // Just made with "+" / Ctrl+N and no title typed: select it so typing replaces it.
    if (task.title === t.newTaskTitle) input?.select();
    return () => {
      const back = returnFocus.current;
      if (back && document.contains(back)) back.focus();
    };
  }, []);

  const saveTitle = () => {
    const next = title.trim();
    if (!next) setTitle(task.title);
    else if (next !== task.title) void actions.updateTask(task.id, { title: next });
  };

  return (
    <aside
      ref={panelRef}
      className="drawer"
      role="dialog"
      aria-label={task.title}
    >
      <header className="drawer__head">
        <textarea
          className="drawer__title-input"
          aria-label={t.drawer.title}
          value={title}
          rows={1}
          disabled={isArchived}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              saveTitle();
              (e.target as HTMLElement).blur();
            }
          }}
        />
        <button className="icon-btn" aria-label={t.drawer.close} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      <div className="drawer__scroll">
        <dl className="fields">
          <dt>{t.drawer.column}</dt>
          <dd>
            <div className="segmented" role="radiogroup" aria-label={t.drawer.column}>
              {STATUSES.map((s) => (
                <button
                  key={s}
                  role="radio"
                  aria-checked={task.status === s}
                  disabled={isArchived}
                  className={task.status === s ? 'is-on' : ''}
                  onClick={() => task.status !== s && void actions.moveTask(task.id, s)}
                >
                  {t.status[s]}
                </button>
              ))}
            </div>
          </dd>

          <dt>
            <label htmlFor="drawer-category">{t.drawer.category}</label>
          </dt>
          <dd>
            <select
              id="drawer-category"
              className="input"
              value={task.categoryId}
              disabled={isArchived}
              onChange={(e) => void actions.updateTask(task.id, { categoryId: e.target.value })}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </dd>

          <dt>{t.drawer.priority}</dt>
          <dd>
            <div className="segmented" role="radiogroup" aria-label={t.drawer.priority}>
              {PRIORITIES.map((p) => (
                <button
                  key={p}
                  role="radio"
                  aria-checked={task.priority === p}
                  disabled={isArchived}
                  className={task.priority === p ? `is-on is-${p}` : ''}
                  onClick={() => task.priority !== p && void actions.updateTask(task.id, { priority: p })}
                >
                  {t.priorityName[p]}
                </button>
              ))}
            </div>
          </dd>

          <dt>
            <label htmlFor="drawer-due">{t.drawer.due}</label>
          </dt>
          <dd className="field-row">
            <input
              id="drawer-due"
              type="date"
              className="input"
              disabled={isArchived}
              value={dateInputFromIso(task.dueAt)}
              onChange={(e) => void actions.updateTask(task.id, { dueAt: dueFromDateInput(e.target.value) })}
            />
            {task.dueAt && !isArchived && (
              <button className="btn btn--ghost btn--sm" onClick={() => void actions.updateTask(task.id, { dueAt: null })}>
                {t.drawer.clear}
              </button>
            )}
          </dd>

          <dt>
            <label htmlFor="drawer-milestone">{t.drawer.milestone}</label>
          </dt>
          <dd>
            <select
              id="drawer-milestone"
              className="input"
              value={task.milestoneId ?? ''}
              disabled={isArchived}
              onChange={(e) => void actions.updateTask(task.id, { milestoneId: e.target.value || null })}
            >
              <option value="">{t.drawer.noMilestone}</option>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} · {formatDay(m.date)}
                </option>
              ))}
            </select>
          </dd>

          <dt>
            <label htmlFor="drawer-remind">{t.drawer.reminder}</label>
          </dt>
          <dd className="field-row">
            <input
              id="drawer-remind"
              type="datetime-local"
              className="input"
              disabled={isArchived}
              value={dateTimeInputFromIso(task.remindAt)}
              onChange={(e) => {
                const iso = isoFromDateTimeInput(e.target.value);
                if (iso || !e.target.value) void actions.updateTask(task.id, { remindAt: iso });
              }}
            />
            {task.remindAt && !isArchived && (
              <button
                className="btn btn--ghost btn--sm"
                onClick={() => void actions.updateTask(task.id, { remindAt: null })}
              >
                {t.drawer.clear}
              </button>
            )}
          </dd>
        </dl>

        <section className="drawer__section">
          <div className="drawer__section-head">
            <h3>{t.drawer.description}</h3>
            {!editingDescription && !isArchived && (
              <button className="btn btn--ghost btn--sm" onClick={() => setEditingDescription(true)}>
                <Icon name="edit" size={14} /> {t.drawer.edit}
              </button>
            )}
          </div>
          {editingDescription ? (
            <MarkdownEditor
              label={t.drawer.description}
              initial={task.description ?? ''}
              onCancel={() => setEditingDescription(false)}
              onSave={async (value) => {
                const description = value.trim() ? value : null;
                if (await actions.updateTask(task.id, { description })) setEditingDescription(false);
              }}
            />
          ) : task.description?.trim() ? (
            <div
              className="drawer__description"
              onDoubleClick={() => !isArchived && setEditingDescription(true)}
            >
              <MarkdownView source={task.description} />
            </div>
          ) : (
            <p className="muted">{t.drawer.noDescription}</p>
          )}
        </section>

        <section className="drawer__section">
          <div className="drawer__section-head">
            <h3>{t.subtasks.title}</h3>
          </div>
          <SubtasksPanel taskId={task.id} readOnly={isArchived} />
        </section>

        <section className="drawer__section">
          <div className="drawer__section-head">
            <h3>{t.notes.title}</h3>
          </div>
          <NotesPanel taskId={task.id} />
        </section>
      </div>

      <footer className="drawer__foot">
        <span className="muted">{t.drawer.created(formatStamp(task.createdAt))}</span>
        {!isArchived && (
          <button
            className="btn btn--ghost btn--danger-text"
            onClick={async () => {
              const id = task.id;
              if (await actions.deleteTask(id)) {
                onClose();
                undoArchiveToast(showToast, () => void actions.restoreTask(id));
              }
            }}
          >
            <Icon name="archive" size={14} /> {t.drawer.archive}
          </button>
        )}
      </footer>
    </aside>
  );
}
