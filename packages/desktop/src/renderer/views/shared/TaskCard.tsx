import { useCallback, useLayoutEffect, useRef, useState, type HTMLAttributes, type Ref, type RefObject } from 'react';
import type { Category, SubtaskCount, Task } from '../../../shared/api.js';
import { useSettings } from '../../app/settings.js';
import { t } from '../../app/strings.js';
import { formatDay, isOverdue } from './dates.js';
import { Checkbox } from './Checkbox.js';
import { Icon } from './Icon.js';
import { NotesFlyout } from './NotesFlyout.js';

export interface TaskCardProps extends Omit<HTMLAttributes<HTMLElement>, 'onToggle'> {
  task: Task;
  category: Category | undefined;
  noteCount: number;
  /** Done / total subtasks; no badge when absent. */
  subtaskCount?: SubtaskCount;
  onToggleDone: (done: boolean) => void;
  onOpen: () => void;
  /** Disables the checkbox and notes (e.g. in the archive). */
  readOnly?: boolean;
  ref?: Ref<HTMLElement>;
  dragging?: boolean;
}

/**
 * Card layout: priority label (top-left), checkbox + title, then due / description / notes,
 * and the category at the bottom right: its full name when it fits, its short label (e.g. `sdy`) when the
 * card is too narrow. A handle on the right edge opens the
 * notes flyout. Clicking the card opens the detail drawer.
 */
export function TaskCard({
  task,
  category,
  noteCount,
  subtaskCount,
  onToggleDone,
  onOpen,
  readOnly = false,
  ref,
  dragging = false,
  className,
  onKeyDown,
  ...rest
}: TaskCardProps) {
  const { settings } = useSettings();
  const [notesOpen, setNotesOpen] = useState(false);
  const metaRef = useRef<HTMLDivElement>(null);
  const fullRef = useRef<HTMLSpanElement>(null);
  const compact = useCompactLabel(metaRef, fullRef);
  const cardEl = useRef<HTMLElement | null>(null);
  const done = task.status === 'done';
  const overdue = isOverdue(task);
  const showPriority = settings.visiblePriorities.includes(task.priority);
  const closeNotes = useCallback(() => setNotesOpen(false), []);

  const setRefs = (el: HTMLElement | null) => {
    cardEl.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) (ref as { current: HTMLElement | null }).current = el;
  };

  return (
    <article
      {...rest}
      ref={setRefs}
      tabIndex={0}
      data-task-id={task.id}
      aria-label={task.title}
      className={[
        'card',
        done && 'card--done',
        dragging && 'card--dragging',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onOpen}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented || e.target !== e.currentTarget) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          onOpen();
        } else if (e.key === ' ' && !readOnly) {
          e.preventDefault();
          onToggleDone(!done);
        }
      }}
    >
      {showPriority && <span className={`prio prio--${task.priority}`}>{t.priority[task.priority]}</span>}
      <div className="card__main">
        {readOnly ? (
          <span className={`checkbox checkbox--static${done ? ' checkbox--checked' : ''}`} aria-hidden="true">
            <Icon name="check" size={12} className="checkbox__mark" />
          </span>
        ) : (
          <Checkbox
            checked={done}
            onChange={onToggleDone}
            label={done ? t.markNotDone(task.title) : t.markDone(task.title)}
          />
        )}
        <span className="card__title">{task.title}</span>
      </div>
      <div className="card__meta" ref={metaRef}>
        {task.dueAt && (
          <span
            className={`badge${overdue ? ' badge--overdue' : ''}`}
            title={overdue ? t.overdue : t.dueOn(new Date(task.dueAt).toLocaleString())}
          >
            <Icon name="clock" size={12} />
            {formatDay(task.dueAt)}
          </span>
        )}
        {task.description?.trim() && (
          <span className="badge badge--icon" title={t.hasDescription} aria-label={t.hasDescription}>
            <Icon name="text" size={12} />
          </span>
        )}
        {subtaskCount && subtaskCount.total > 0 && (
          <span
            className={`badge${subtaskCount.done === subtaskCount.total ? ' badge--complete' : ''}`}
            title={t.subtasks.count(subtaskCount.done, subtaskCount.total)}
            aria-label={t.subtasks.count(subtaskCount.done, subtaskCount.total)}
          >
            <Icon name="checklist" size={12} />
            {subtaskCount.done}/{subtaskCount.total}
          </span>
        )}
        {noteCount > 0 && (
          <button
            type="button"
            className="badge badge--button"
            aria-label={t.notesCount(noteCount)}
            disabled={readOnly}
            onClick={(e) => {
              e.stopPropagation();
              setNotesOpen((o) => !o);
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <Icon name="note" size={12} />
            {noteCount}
          </button>
        )}
        {category && (
          <span className={`card__cat${compact ? ' is-compact' : ''}`} title={category.name}>
            <span ref={fullRef} className="card__cat-full" aria-hidden={compact || undefined}>
              {category.name}
            </span>
            <span className="card__cat-short" aria-hidden={!compact || undefined}>
              {category.abbreviation}
            </span>
          </span>
        )}
      </div>
      {!readOnly && (
        <button
          type="button"
          className="card__handle"
          aria-label={t.openNotes}
          aria-expanded={notesOpen}
          onClick={(e) => {
            e.stopPropagation();
            setNotesOpen((o) => !o);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Icon name="chevron" size={12} />
        </button>
      )}
      {notesOpen && cardEl.current && <NotesFlyout taskId={task.id} card={cardEl.current} onClose={closeNotes} />}
    </article>
  );
}

/**
 * Whether the category's full name doesn't fit in the meta row next to the badges. The full name stays
 * in the DOM (hidden when compact) so its width can always be measured; re-checked whenever the row resizes.
 */
function useCompactLabel(metaRef: RefObject<HTMLDivElement | null>, fullRef: RefObject<HTMLSpanElement | null>): boolean {
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const meta = metaRef.current;
    if (!meta || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const full = fullRef.current;
      if (!full) return;
      const label = full.parentElement;
      const style = getComputedStyle(meta);
      const gap = parseFloat(style.columnGap) || 0;
      let used = parseFloat(style.paddingLeft) || 0;
      for (const child of Array.from(meta.children)) {
        if (child !== label) used += (child as HTMLElement).offsetWidth + gap;
      }
      setCompact(full.offsetWidth > meta.clientWidth - used);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(meta);
    return () => observer.disconnect();
  });
  return compact;
}
