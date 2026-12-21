import { useEffect, useRef } from 'react';

export default function ConfirmationDialog({ open, title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel', busy = false, onConfirm, onCancel }) {
  const cancelRef = useRef(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    function onKeyDown(event) {
      if (event.key === 'Escape' && !busy) { event.preventDefault(); onCancel?.(); return; }
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll('button:not(:disabled)');
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={event => { if (event.target === event.currentTarget && !busy) onCancel?.(); }}>
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby="confirmation-title" aria-describedby={description ? 'confirmation-description' : undefined}
        className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg">
        <h2 id="confirmation-title" className="text-lg font-semibold">{title}</h2>
        {description && <p id="confirmation-description" className="mt-2 text-sm text-muted-foreground">{description}</p>}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button ref={cancelRef} type="button" disabled={busy} onClick={onCancel} className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-60">{cancelLabel}</button>
          <button type="button" disabled={busy} onClick={onConfirm} className="rounded-md bg-destructive px-4 py-2 text-sm font-medium text-background disabled:opacity-60">{busy ? 'Please wait…' : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
