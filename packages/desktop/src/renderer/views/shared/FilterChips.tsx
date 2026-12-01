import { useState } from 'react';
import type { Category } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';
import { CategoryEditor, ColorSwatches, nextCategoryColor } from './CategoryEditor.js';
import { Modal } from './Dialog.js';
import { Icon } from './Icon.js';
import { Popover } from './Popover.js';

export interface FilterChipsProps {
  /** Selected category ids (empty = All). Default: the shared filter from `useViewState()`. */
  selected?: ReadonlySet<string>;
  onToggle?: (id: string) => void;
  onClear?: () => void;
}

/**
 * Category filter: "All" plus one chip per category (multi-select). Right-click or ⋯ edits a
 * category, "+" creates one, the sliders button opens the Manage dialog. A view can pass its own
 * selection (e.g. the Roadmap's independent filter); otherwise the shared one is used.
 */
export function FilterChips({ selected, onToggle, onClear }: FilterChipsProps = {}) {
  const { categories, actions } = useTaskData();
  const shared = useViewState();
  const selectedIds = selected ?? shared.filters.categoryIds;
  const toggleCategory = onToggle ?? shared.toggleCategory;
  const clearCategories = onClear ?? shared.clearCategories;
  const [menu, setMenu] = useState<{ category: Category; anchor: HTMLElement } | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [managing, setManaging] = useState(false);

  const create = async () => {
    const name = newName.trim();
    if (!name) return setAdding(false);
    if (await actions.createCategory({ name, color: nextCategoryColor(categories) })) {
      setNewName('');
      setAdding(false);
    }
  };

  return (
    <div className="chips" role="toolbar" aria-label={t.filterByCategory}>
      <button className="chip" aria-pressed={selectedIds.size === 0} onClick={clearCategories}>
        {t.allCategories}
      </button>
      {categories.map((c) => {
        const on = selectedIds.has(c.id);
        return (
          <span key={c.id} className={`chip-wrap${on ? ' is-on' : ''}`}>
            <button
              className="chip"
              aria-pressed={on}
              onClick={() => toggleCategory(c.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ category: c, anchor: e.currentTarget });
              }}
            >
              <span className="chip__dot" style={{ background: c.color }} aria-hidden="true" />
              {c.name}
            </button>
            <button
              className="chip__more"
              aria-label={`${t.rename} ${c.name}`}
              onClick={(e) => setMenu({ category: c, anchor: e.currentTarget.previousElementSibling as HTMLElement })}
            >
              <Icon name="more" size={14} />
            </button>
          </span>
        );
      })}
      {adding ? (
        <input
          className="chip chip--input"
          autoFocus
          aria-label={t.newCategory}
          placeholder={t.newCategory}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onBlur={() => void create()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void create();
            if (e.key === 'Escape') {
              e.stopPropagation();
              setNewName('');
              setAdding(false);
            }
          }}
        />
      ) : (
        <button className="chip chip--ghost" aria-label={t.newCategory} onClick={() => setAdding(true)}>
          <Icon name="plus" size={14} />
        </button>
      )}
      <button className="icon-btn icon-btn--sm" aria-label={t.manageCategories} title={t.manageCategories} onClick={() => setManaging(true)}>
        <Icon name="edit" size={15} />
      </button>

      {menu && (
        <Popover anchor={menu.anchor} label={menu.category.name} onClose={() => setMenu(null)}>
          {/* Re-read the category so edits show immediately. */}
          <CategoryEditor
            key={menu.category.id}
            category={categories.find((c) => c.id === menu.category.id) ?? menu.category}
            onDeleted={() => setMenu(null)}
          />
        </Popover>
      )}
      {managing && <ManageCategoriesDialog onClose={() => setManaging(false)} />}
    </div>
  );
}

export function ManageCategoriesDialog({ onClose }: { onClose: () => void }) {
  const { categories, actions } = useTaskData();
  const [name, setName] = useState('');
  const [color, setColor] = useState(() => nextCategoryColor(categories));

  const add = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (await actions.createCategory({ name: trimmed, color })) {
      setName('');
      setColor(nextCategoryColor([...categories, { color } as Category]));
    }
  };

  return (
    <Modal title={t.manageCategories} onClose={onClose} width={520}>
      <ul className="manage-list">
        {categories.map((c) => (
          <li key={c.id}>
            <CategoryEditor category={c} />
          </li>
        ))}
      </ul>
      <div className="manage-add">
        <input
          className="input"
          placeholder={t.newCategory}
          aria-label={t.newCategory}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
        <ColorSwatches value={color} onChange={setColor} />
        <button className="btn btn--primary" disabled={!name.trim()} onClick={() => void add()}>
          {t.addCategory}
        </button>
      </div>
    </Modal>
  );
}
