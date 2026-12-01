import { useState } from 'react';
import type { Milestone } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { dateInputFromIso, dueFromDateInput } from '../shared/dates.js';
import { Modal, useConfirm } from '../shared/Dialog.js';
import { useTaskData } from '../useTaskData.js';

/** Create (no `milestone`) or edit a milestone: title, date, category, markdown description. */
export function MilestoneDialog({
  milestone,
  defaultCategoryId,
  onClose,
}: {
  milestone?: Milestone;
  defaultCategoryId?: string;
  onClose: () => void;
}) {
  const { categories, tasks, defaultCategory, actions } = useTaskData();
  const confirm = useConfirm();
  const [title, setTitle] = useState(milestone?.title ?? '');
  const [date, setDate] = useState(dateInputFromIso(milestone?.date ?? new Date().toISOString()));
  const [categoryId, setCategoryId] = useState(milestone?.categoryId ?? defaultCategoryId ?? defaultCategory?.id ?? '');
  const [description, setDescription] = useState(milestone?.description ?? '');
  const linked = milestone ? tasks.filter((x) => x.milestoneId === milestone.id).length : 0;
  const valid = title.trim() !== '' && date !== '';

  const save = async () => {
    const iso = dueFromDateInput(date);
    if (!valid || !iso) return;
    const fields = { title: title.trim(), date: iso, categoryId, description: description.trim() ? description : null };
    const saved = milestone ? await actions.updateMilestone(milestone.id, fields) : await actions.createMilestone(fields);
    if (saved) onClose();
  };

  return (
    <Modal title={milestone ? t.milestone.edit : t.milestone.create} onClose={onClose} width={440}>
      <form
        className="milestone-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="milestone-form__field">
          <span>{t.milestone.title}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} data-autofocus />
        </label>
        <div className="milestone-form__row">
          <label className="milestone-form__field">
            <span>{t.milestone.date}</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="milestone-form__field">
            <span>{t.milestone.category}</span>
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
          <span>{t.milestone.description}</span>
          <textarea className="input" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        {milestone && <p className="muted milestone-form__linked">{t.milestone.linkedTasks(linked)}</p>}
        <div className="modal__actions">
          {milestone && (
            <button
              type="button"
              className="btn btn--ghost btn--danger-text milestone-form__delete"
              onClick={async () => {
                if (await confirm(t.milestone.deleteConfirm, { confirmLabel: t.milestone.delete, danger: true })) {
                  if (await actions.deleteMilestone(milestone.id)) onClose();
                }
              }}
            >
              {t.milestone.delete}
            </button>
          )}
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            {t.milestone.cancel}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!valid}>
            {t.milestone.save}
          </button>
        </div>
      </form>
    </Modal>
  );
}
