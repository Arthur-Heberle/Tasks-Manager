import { useEffect, useRef, useState } from 'react';
import { t } from '../../app/strings.js';
import { quickAddCategoryId } from '../shared/filters.js';
import { Icon } from '../shared/Icon.js';
import { isTyping } from '../shared/keyboard.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';

/** Title + optional category. Enter adds to the bottom of To do and keeps focus for the next one. */
export function QuickAdd() {
  const { categories, actions } = useTaskData();
  const { filters, quickAddRequested, consumeQuickAdd } = useViewState();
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

  // Ctrl+N anywhere, or N when not typing, focuses quick-add.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctrlN = e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'n';
      const plainN = !e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'n' && !isTyping(e.target);
      if (ctrlN || plainN) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    const created = await actions.createTask({ title: trimmed, categoryId: categoryId || undefined });
    setBusy(false);
    if (created) setTitle('');
    inputRef.current?.focus();
  };

  return (
    <form
      className="quick-add"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Icon name="plus" className="quick-add__icon" />
      <input
        ref={inputRef}
        className="quick-add__title"
        aria-label={t.quickAddPlaceholder}
        placeholder={`${t.quickAddPlaceholder}  (Ctrl+N)`}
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
