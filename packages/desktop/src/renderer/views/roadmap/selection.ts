/** Pure multi-select rules for the Roadmap (Ctrl+click toggles, Shift+click selects a range). */

export interface Selection {
  ids: ReadonlySet<string>;
  /** Where the next Shift+click range starts. */
  anchor: string | null;
}

export const EMPTY_SELECTION: Selection = { ids: new Set(), anchor: null };

export interface ClickModifiers {
  ctrl: boolean;
  shift: boolean;
}

/**
 * Next selection after clicking `id`. `order` is every visible item id in date order.
 * - Ctrl: add or remove `id`; it becomes the anchor.
 * - Shift: select everything from the anchor to `id` (in date order); the anchor stays.
 *   Ctrl+Shift adds that range to the current selection.
 * - Neither: returns null (a plain click is not a selection change).
 */
export function clickSelection(
  current: Selection,
  id: string,
  order: readonly string[],
  mods: ClickModifiers,
): Selection | null {
  if (mods.shift) {
    const anchor = current.anchor && order.includes(current.anchor) ? current.anchor : id;
    const a = order.indexOf(anchor);
    const b = order.indexOf(id);
    if (b === -1) return current;
    const [from, to] = a <= b ? [a, b] : [b, a];
    const range = order.slice(from, to + 1);
    const ids = new Set(mods.ctrl ? [...current.ids, ...range] : range);
    return { ids, anchor };
  }
  if (mods.ctrl) {
    const ids = new Set(current.ids);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    return { ids, anchor: id };
  }
  return null;
}

/** Drops ids that are no longer visible (filtered out, deleted, archived). */
export function pruneSelection(current: Selection, visible: ReadonlySet<string>): Selection {
  const ids = [...current.ids].filter((id) => visible.has(id));
  if (ids.length === current.ids.size && (!current.anchor || visible.has(current.anchor))) return current;
  return { ids: new Set(ids), anchor: current.anchor && visible.has(current.anchor) ? current.anchor : null };
}
