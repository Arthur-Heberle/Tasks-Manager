import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** A small panel anchored below an element. Closes on outside click and Esc. */
export function Popover({
  anchor,
  onClose,
  children,
  align = 'start',
  label,
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  align?: 'start' | 'end';
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const a = anchor.getBoundingClientRect();
    const w = ref.current.offsetWidth;
    const left = align === 'end' ? a.right - w : a.left;
    setPos({ top: a.bottom + 6, left: Math.max(8, Math.min(left, window.innerWidth - w - 8)) });
  }, [anchor, align]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || anchor?.contains(target)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    ref.current?.querySelector<HTMLElement>('[data-autofocus], input, button')?.focus();
    return () => document.removeEventListener('mousedown', onDown);
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={ref}
      className="popover"
      role="dialog"
      aria-label={label}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
          anchor?.focus();
        }
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
