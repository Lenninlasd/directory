import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { strings } from '../../strings.ts';

interface OrderDrawerProps {
  open: boolean;
  /** Called once the side panel has closed, by any means: "Cerrar pedido" sets `open` to false, Escape and a tap
   * outside close the dialog itself. */
  onClose: () => void;
  /** The order panel. */
  children: ReactNode;
}

// directory spec, "Store page order panel", scenarios "The side panel" and "Closing the side panel"; add-store-page
// design D-15. A native modal dialog, like the information dialog: the browser gives the focus trap, Escape, and the
// inert page. Anchored to the right edge at full height, it slides in from `@starting-style` (Tailwind's `starting:`
// variant), only when the system does not ask for reduced motion.
export function OrderDrawer({ open, onClose, children }: OrderDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // The page behind it does not scroll, with the class of the other dialogs (design D-17).
  useEffect(() => {
    if (!open) {
      return;
    }
    document.documentElement.classList.add('overflow-hidden');
    return () => document.documentElement.classList.remove('overflow-hidden');
  }, [open]);

  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      aria-label={strings.orderTitle}
      // React passes `close` events up through the component tree, so only act on this dialog's own.
      onClose={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      // The dialog element itself is only hit outside its content, on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      className="my-0 mr-0 ml-auto h-dvh max-h-dvh w-full max-w-sm bg-paper p-0 shadow-2xl backdrop:bg-espresso/40 sm:rounded-l-3xl motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-soft motion-safe:starting:open:translate-x-full"
    >
      <div className="flex h-full flex-col">{children}</div>
    </dialog>
  );
}
