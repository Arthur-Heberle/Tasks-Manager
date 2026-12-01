/**
 * Translates a drop inside a *filtered* column into the `position` that `tasks.move` expects
 * (index among all of the column's other tasks).
 *
 * `visibleAfter` is the visible order of the target column after the drop, including the moved id.
 * `fullColumn` is every task id of the target column (top to bottom), excluding the moved one.
 * The task lands right before its next visible neighbour, or right after the previous one.
 * Returns `undefined` (= bottom) when the column has no visible neighbours.
 */
export function positionForDrop(movedId: string, visibleAfter: readonly string[], fullColumn: readonly string[]): number | undefined {
  const i = visibleAfter.indexOf(movedId);
  if (i === -1) return undefined;
  const next = visibleAfter[i + 1];
  if (next !== undefined) {
    const at = fullColumn.indexOf(next);
    if (at !== -1) return at;
  }
  const prev = visibleAfter[i - 1];
  if (prev !== undefined) {
    const at = fullColumn.indexOf(prev);
    if (at !== -1) return at + 1;
  }
  return undefined;
}
