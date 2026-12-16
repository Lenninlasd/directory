import { useLayoutEffect, useMemo, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';

/** Less than this is a browser bar or rounding, not an on-screen keyboard. */
const MIN_KEYBOARD_HEIGHT_PX = 100;

interface VisibleAreaStyle extends CSSProperties {
  /** The space from the bottom of the window to the bottom of what is visible: the keyboard. */
  '--visible-bottom': string;
  '--visible-height': string;
}

function subscribe(onChange: () => void): () => void {
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', onChange);
  viewport?.addEventListener('scroll', onChange);
  return () => {
    viewport?.removeEventListener('resize', onChange);
    viewport?.removeEventListener('scroll', onChange);
  };
}

/** A text, so React re-renders only when a value changes. Empty when there is nothing to adjust. */
function getSnapshot(): string {
  const viewport = window.visualViewport;
  if (!viewport) {
    return '';
  }
  const isZoomed = Math.abs(viewport.scale - 1) > 0.01;
  if (isZoomed || window.innerHeight - viewport.height < MIN_KEYBOARD_HEIGHT_PX) {
    return '';
  }
  const bottom = Math.max(0, Math.round(window.innerHeight - viewport.offsetTop - viewport.height));
  return `${bottom} ${Math.round(viewport.height)}`;
}

/**
 * The part of the screen that the on-screen keyboard leaves visible, as CSS variables for a dialog, or `undefined`
 * while there is no keyboard or the page is zoomed (fix-hours-editor-keyboard design D-1). The keyboard does not
 * resize the window, so fixed elements and `dvh` do not notice it.
 */
export function useVisibleArea(): VisibleAreaStyle | undefined {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);
  return useMemo(() => {
    if (snapshot === '') {
      return undefined;
    }
    const [bottom = '0', height = '0'] = snapshot.split(' ');
    return { '--visible-bottom': `${bottom}px`, '--visible-height': `${height}px` };
  }, [snapshot]);
}

/**
 * `useVisibleArea` for a dialog that holds the hours editor: the style rests it on the on-screen keyboard
 * (business-editing spec, "Hours editor and the on-screen keyboard"). The smaller dialog can leave the text box out of
 * view, so it is scrolled back into it, only when the height changes: the admin can then scroll to "Guardar"
 * (fix-hours-editor-keyboard design D-2; edit-hours-on-store-page design D-7).
 */
export function useDialogAboveKeyboard(dialogRef: RefObject<HTMLDialogElement | null>): VisibleAreaStyle | undefined {
  const visibleAreaStyle = useVisibleArea();
  const visibleHeight = visibleAreaStyle?.['--visible-height'];
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (visibleHeight !== undefined && focused instanceof HTMLTextAreaElement && dialogRef.current?.contains(focused)) {
      focused.scrollIntoView({ block: 'nearest' });
    }
  }, [visibleHeight, dialogRef]);
  return visibleAreaStyle;
}
