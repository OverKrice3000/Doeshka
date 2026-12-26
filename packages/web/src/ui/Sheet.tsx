import { useEffect, useRef, type ReactNode } from 'react';
import { useBackButton } from '../telegram';

/** A bottom sheet menu. Closes on a press outside, on Esc and with its button. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useBackButton(onClose);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet-body">
        <h2>{title}</h2>
        {children}
        <button type="button" className="sheet-action" onClick={onClose}>
          Отмена
        </button>
      </div>
    </dialog>
  );
}
