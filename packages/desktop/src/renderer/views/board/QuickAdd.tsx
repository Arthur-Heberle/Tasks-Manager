import { useEffect, useRef, useState } from 'react';
import { t } from '../../app/strings.js';
import { quickAddCategoryId } from '../shared/filters.js';
import { Icon } from '../shared/Icon.js';
import { isTyping } from '../shared/keyboard.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';

/**
 * Title + optional category. Enter adds to the bottom of To do and keeps focus for the next one.
 * "+" (or Ctrl+N / N) creates the task the same way and opens it in the side panel to fill in the rest.
 * A task created without a due date gets the "Default due date" setting (applied in main).
 */
export function QuickAdd() {
  const { categories, actions } = useTaskData();
  const { filters, quickAddRequested, consumeQuickAdd, openTask } = useViewState();
  const suggested = quickAddCategoryId(filters.categoryIds, categories) ?? '';
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState(suggested);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Follow the filter: a single selected chip becomes the default category.
  useEffect(() => setCategoryId(suggested), [suggested]);

  // Tray "New task" asked for focus.
  useEffect(() => {
    if (!quickAddRequested) return;
    consumeQuickAdd();
    inputRef.current?.focus();
  }, [quickAddRequested, consumeQuickAdd]);

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    const created = await actions.createTask({ title: trimmed, categoryId: categoryId || undefined });
    setBusy(false);
    if (created) setTitle('');
    inputRef.current?.focus();
  };

  /** Creates the task now (typed title, or "New task") and opens it in the side panel. */
  const openNew = async () => {
    if (busy) return;
    setBusy(true);
    const created = await actions.createTask({
      title: title.trim() || t.newTaskTitle,
      categoryId: categoryId || undefined,
    });
    setBusy(false);
    if (!created) return;
    setTitle('');
    openTask(created.id);
  };
  const openNewRef = useRef(openNew);
  openNewRef.current = openNew;

  // Ctrl+N anywhere, or N when not typing, does the same as "+".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctrlN = e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'n';
      const plainN = !e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'n' && !isTyping(e.target);
      if (ctrlN || plainN) {
        e.preventDefault();
        void openNewRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <form
      className="quick-add"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <button
        type="button"
        className="icon-btn icon-btn--sm quick-add__icon"
        aria-label={t.quickAddOpen}
        title={`${t.quickAddOpen}  (Ctrl+N)`}
        disabled={busy}
        onClick={() => void openNew()}
      >
        <Icon name="plus" />
      </button>
      <input
        ref={inputRef}
        className="quick-add__title"
        aria-label={t.quickAddPlaceholder}
        placeholder={t.quickAddPlaceholder}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setTitle('');
            e.currentTarget.blur();
          }
        }}
      />
      <select
        className="quick-add__category"
        aria-label={t.quickAddCategory}
        value={categoryId}
        onChange={(e) => setCategoryId(e.target.value)}
      >
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <button className="btn btn--primary btn--sm" type="submit" disabled={!title.trim() || busy}>
        {t.add}
      </button>
    </form>
  );
}
