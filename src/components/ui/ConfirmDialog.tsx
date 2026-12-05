import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './Button';
import { AlertTriangleIcon } from './Icons';

interface Props {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirmação de ações destrutivas, usando <dialog> nativo (foco preso e Esc fecham por padrão). */
export function ConfirmDialog({ open, title, children, confirmLabel, busy, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onCancel(); }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-6 text-ink shadow-pop open:animate-dialog-in backdrop:bg-brand-900/50 backdrop:backdrop-blur-[2px]">
      <div className="flex gap-4">
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-danger-bg text-danger"><AlertTriangleIcon width={20} height={20} /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold">{title}</h2>
          <div className="mt-1.5 text-sm text-muted">{children}</div>
        </div>
      </div>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
        <Button variant="secondary" onClick={onCancel} disabled={busy}>Voltar</Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>{busy ? 'Aguarde…' : confirmLabel}</Button>
      </div>
    </dialog>
  );
}
