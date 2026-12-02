import { useState } from 'react';
import type { Priority } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { dateInputFromIso, dueFromDateInput, formatDay } from '../shared/dates.js';
import { Modal } from '../shared/Dialog.js';
import { useTaskData } from '../useTaskData.js';

const PRIORITIES: Priority[] = ['low', 'med', 'high'];

/**
 * Creates a dated task from the Roadmap (the Roadmap only shows tasks with a due date).
 * `date` is a local `yyyy-mm-dd` (e.g. the day that was double-clicked); default today.
 */
export function TaskDialog({
  date,
  defaultCategoryId,
  onClose,
}: {
  date?: string;
  defaultCategoryId?: string;
  onClose: () => void;
}) {
  const { categories, categoryById, milestones, defaultCategory, actions } = useTaskData();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(date ?? dateInputFromIso(new Date().toISOString()));
  const [categoryId, setCategoryId] = useState(defaultCategoryId ?? defaultCategory?.id ?? '');
  const [milestoneId, setMilestoneId] = useState('');
  const [priority, setPriority] = useState<Priority>('med');
  const [description, setDescription] = useState('');
  const valid = title.trim() !== '' && due !== '';

  const save = async () => {
    const dueAt = dueFromDateInput(due);
    if (!valid || !dueAt) return;
    const created = await actions.createTask({
      title: title.trim(),
      dueAt,
      categoryId: categoryId || undefined,
      priority,
      milestoneId: milestoneId || null,
      description: description.trim() ? description : null,
    });
    if (created) onClose();
  };

  return (
    <Modal title={t.roadmap.newTask} onClose={onClose} width={440}>
      <form
        className="milestone-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="milestone-form__field">
          <span>{t.drawer.title}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} data-autofocus />
        </label>
        <div className="milestone-form__row">
          <label className="milestone-form__field">
            <span>{t.drawer.due}</span>
            <input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <label className="milestone-form__field">
            <span>{t.drawer.category}</span>
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="milestone-form__field">
          <span>{t.drawer.priority}</span>
          <select className="input" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {t.priorityName[p]}
              </option>
            ))}
          </select>
        </label>
        <div className="milestone-form__field">
          <span id="task-dialog-milestone">{t.drawer.milestone}</span>
          {/* Every milestone is visible: pick one directly (◆ in its category color + name). */}
          <div className="ms-picker" role="radiogroup" aria-labelledby="task-dialog-milestone">
            {[null, ...milestones].map((m) => {
              const id = m?.id ?? '';
              const on = milestoneId === id;
              const color = m ? (categoryById.get(m.categoryId)?.color ?? 'var(--muted)') : undefined;
              return (
                <button
                  key={id || 'none'}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={`ms-picker__item${on ? ' is-on' : ''}`}
                  style={color ? { ['--cat' as string]: color } : undefined}
                  title={m ? `${m.title} · ${formatDay(m.date)}` : undefined}
                  onClick={() => setMilestoneId(id)}
                >
                  {m && <span className="ms-picker__diamond" aria-hidden="true" />}
                  <span className="ms-picker__name">{m ? m.title : t.drawer.noMilestone}</span>
                </button>
              );
            })}
          </div>
        </div>
        <label className="milestone-form__field">
          <span>{t.milestone.description}</span>
          <textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t.milestone.cancel}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!valid}>
            {t.roadmap.addTask}
          </button>
        </div>
      </form>
    </Modal>
  );
}
