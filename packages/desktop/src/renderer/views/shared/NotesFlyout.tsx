import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../app/strings.js';
import { NotesPanel } from './NotesPanel.js';

const WIDTH = 300;

/**
 * The notes panel that slides out of a card's edge. It sits flush against the card (right side,
 * or left when there is no room) so it reads as part of the card.
 */
export function NotesFlyout({ taskId, card, onClose }: { taskId: string; card: HTMLElement; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number; side: 'right' | 'left' } | null>(null);

  useLayoutEffect(() => {
    const update = () => {
      const r = card.getBoundingClientRect();
      const roomRight = window.innerWidth - r.right;
      const side = roomRight >= WIDTH + 12 || roomRight >= r.left ? 'right' : 'left';
      const maxTop = window.innerHeight - (ref.current?.offsetHeight ?? 200) - 8;
      setPlace({ top: Math.max(8, Math.min(r.top, maxTop)), left: side === 'right' ? r.right : r.left - WIDTH, side });
    };
    update();
    window.addEventListener('resize', update);
    // Columns scroll; follow the card.
    document.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', update, true);
    };
  }, [card]);

  useEffect(() => {
    card.classList.add('card--flyout-open');
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || card.contains(target)) return;
      // Clicks inside a modal opened from the flyout (e.g. confirm delete) don't close it.
      if ((target as Element).closest?.('.modal-backdrop')) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    ref.current?.querySelector('textarea')?.focus();
    return () => {
      card.classList.remove('card--flyout-open', 'card--flyout-left');
      document.removeEventListener('mousedown', onDown);
    };
  }, [card, onClose]);

  useEffect(() => {
    card.classList.toggle('card--flyout-left', place?.side === 'left');
  }, [card, place?.side]);

  return createPortal(
    <div
      ref={ref}
      className={`flyout flyout--${place?.side ?? 'right'}`}
      role="dialog"
      aria-label={t.notes.title}
      style={{ top: place?.top ?? -9999, left: place?.left ?? -9999, width: WIDTH }}
      // React events bubble through portals: keep them from reaching the card (open drawer, drag).
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          onClose();
          card.focus();
        }
      }}
    >
      <NotesPanel taskId={taskId} compact />
    </div>,
    document.body,
  );
}
