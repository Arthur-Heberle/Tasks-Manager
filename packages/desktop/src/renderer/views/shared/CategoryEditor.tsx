import { useState, type KeyboardEvent } from 'react';
import type { Category } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';
import { useConfirm } from './Dialog.js';

/** Muted swatches. Categories keep a color, but it only shows as a small dot on the chips. */
export const CATEGORY_COLORS = ['#64748B', '#3B82F6', '#F59E0B', '#22C55E', '#A855F7', '#EF4444', '#14B8A6', '#EC4899'];

export function nextCategoryColor(categories: readonly Category[]): string {
  const used = new Set(categories.map((c) => c.color.toUpperCase()));
  return CATEGORY_COLORS.find((c) => !used.has(c)) ?? CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length]!;
}

export function ColorSwatches({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={t.categoryColor}>
      {CATEGORY_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value.toUpperCase() === c}
          aria-label={c}
          className="swatch"
          style={{ background: c }}
          onClick={() => onChange(c)}
        />
      ))}
    </div>
  );
}

/** Edit one category: name, short label, color, delete. Saves each field on blur / Enter / click. */
export function CategoryEditor({ category, onDeleted }: { category: Category; onDeleted?: () => void }) {
  const { actions, defaultCategory } = useTaskData();
  const { filters, toggleCategory } = useViewState();
  const confirm = useConfirm();
  const [name, setName] = useState(category.name);
  const [abbr, setAbbr] = useState(category.abbreviation);

  const saveName = async () => {
    const next = name.trim();
    if (!next || next === category.name) return setName(category.name);
    if (!(await actions.updateCategory(category.id, { name: next }))) setName(category.name);
  };
  const saveAbbr = async () => {
    const next = abbr.trim().toLowerCase();
    if (!next || next === category.abbreviation) return setAbbr(category.abbreviation);
    const saved = await actions.updateCategory(category.id, { abbreviation: next });
    setAbbr(saved ? saved.abbreviation : category.abbreviation);
  };
  const enter = (save: () => void) => (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      save();
    }
  };

  return (
    <div className="cat-editor">
      <label className="cat-editor__field">
        <span>{t.categoryName}</span>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void saveName()}
          onKeyDown={enter(() => void saveName())}
        />
      </label>
      <label className="cat-editor__field cat-editor__field--abbr">
        <span>{t.categoryAbbreviation}</span>
        <input
          className="input"
          value={abbr}
          maxLength={4}
          onChange={(e) => setAbbr(e.target.value.replace(/\s/g, '').toLowerCase())}
          onBlur={() => void saveAbbr()}
          onKeyDown={enter(() => void saveAbbr())}
        />
      </label>
      <ColorSwatches value={category.color} onChange={(color) => void actions.updateCategory(category.id, { color })} />
      {category.isDefault ? (
        <p className="muted cat-editor__note">{t.defaultCategoryLocked}</p>
      ) : (
        <button
          className="btn btn--ghost btn--danger-text btn--sm"
          onClick={async () => {
            const ok = await confirm(t.deleteCategoryConfirm(category.name, defaultCategory?.name ?? 'Tasks'), {
              confirmLabel: t.delete,
              danger: true,
            });
            if (ok && (await actions.deleteCategory(category.id))) {
              if (filters.categoryIds.has(category.id)) toggleCategory(category.id);
              onDeleted?.();
            }
          }}
        >
          {t.deleteCategory}
        </button>
      )}
    </div>
  );
}
