import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../../app/strings.js';

/** Modal overlay. Esc and a click on the backdrop close it. Focus moves into it. */
export function Modal({
  title,
  onClose,
  children,
  width = 420,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('[data-autofocus], input, button, textarea, select');
    first?.focus();
    return () => previous?.focus?.();
  }, []);
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <h2 className="modal__title">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

interface ConfirmRequest {
  message: string;
  confirmLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
}

const ConfirmContext = createContext<((message: string, opts?: { confirmLabel?: string; danger?: boolean }) => Promise<boolean>) | null>(null);

/** In-app confirmation (never a native dialog, which would block the window). */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const confirm = useCallback(
    (message: string, opts: { confirmLabel?: string; danger?: boolean } = {}) =>
      new Promise<boolean>((resolve) =>
        setRequest({ message, confirmLabel: opts.confirmLabel ?? t.confirm, danger: opts.danger ?? false, resolve }),
      ),
    [],
  );
  const finish = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && (
        <Modal title={t.confirm} onClose={() => finish(false)}>
          <p className="modal__text">{request.message}</p>
          <div className="modal__actions">
            <button className="btn" onClick={() => finish(false)}>
              {t.cancel}
            </button>
            <button
              className={`btn ${request.danger ? 'btn--danger' : 'btn--primary'}`}
              data-autofocus
              onClick={() => finish(true)}
            >
              {request.confirmLabel}
            </button>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm() must be used inside <ConfirmProvider>');
  return ctx;
}
