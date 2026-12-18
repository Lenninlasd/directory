import { useRef } from 'react';
import { strings } from '../../strings.ts';

interface QuantityControlProps {
  /** `{producto}`: the product's name followed by its variant (`productTitle`). */
  productTitle: string;
  units: number;
  onAdd: () => void;
  onRemove: () => void;
  /** 36 px buttons with a fine pointer, for the order panel; 44 px with a coarse one (design D-15). */
  compact?: boolean;
  /**
   * `false` while the store is closed: the "+" stays focusable with its name, but is `aria-disabled` and ignores
   * activation, so a focused "+" keeps the focus when the store closes (add-store-open-status design D-8).
   */
  canAdd?: boolean;
  /**
   * Writes "Agregar" next to the "+" while the product is not in the order, for the product dialog. The same button
   * then becomes the "+" of the pill, so the focus stays on it (add-product-photos design D-18).
   */
  showsAddText?: boolean;
}

// directory spec, "Store page quantities": a round "+" while the row is not in the order, and "−", the units, and "+"
// once it is. The "+" is the same element in both states, so focus can stay on it.
export function QuantityControl({
  productTitle,
  units,
  onAdd,
  onRemove,
  compact = false,
  canAdd = true,
  showsAddText = false,
}: QuantityControlProps) {
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const isInOrder = units > 0;
  const size = compact ? 'size-9 text-lg pointer-coarse:size-11 pointer-coarse:text-xl' : 'size-11 text-xl';
  const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso';
  // Hover effects apart, so a disabled "+" has none instead of two that conflict.
  const pillButton = `grid ${size} place-items-center rounded-full leading-none transition-colors ${focusRing}`;
  const pillHover = 'hover:bg-cream/15';
  const roundButton = `grid ${size} place-items-center rounded-full border border-espresso/30 bg-paper leading-none text-espresso transition-colors ${focusRing}`;
  const roundHover = 'hover:border-espresso hover:bg-espresso hover:text-cream';
  const textButton = `inline-flex min-h-11 items-center gap-2 rounded-full bg-espresso px-5 text-sm font-medium text-cream transition-opacity ${focusRing}`;
  const hasAddText = showsAddText && !isInOrder;
  const addHover = isInOrder ? pillHover : roundHover;

  // design D-24: the "−" that takes the units to zero disappears, so focus goes to the round "+" first.
  const removeOne = () => {
    if (units === 1) {
      addButtonRef.current?.focus();
    }
    onRemove();
  };

  return (
    <div
      className={`flex shrink-0 items-center rounded-full ${isInOrder ? 'bg-espresso text-cream motion-safe:animate-pop' : ''}`}
    >
      {isInOrder && (
        <>
          <button type="button" onClick={removeOne} aria-label={strings.removeUnitLabel(productTitle)} className={`${pillButton} ${pillHover}`}>
            −
          </button>
          {/* Read as text. The key replays the pop each time the units change. */}
          <span key={units} className="w-6 text-center font-semibold tabular-nums motion-safe:animate-pop">
            {units}
          </span>
        </>
      )}
      <button
        ref={addButtonRef}
        type="button"
        onClick={canAdd ? onAdd : undefined}
        aria-disabled={canAdd ? undefined : true}
        aria-label={strings.addUnitLabel(productTitle)}
        className={
          hasAddText
            ? `${textButton} ${canAdd ? 'hover:opacity-85' : 'cursor-not-allowed opacity-40'}`
            : `${isInOrder ? pillButton : roundButton} ${canAdd ? addHover : 'cursor-not-allowed opacity-40'}`
        }
      >
        {hasAddText && strings.addUnit}
        {hasAddText ? (
          <span aria-hidden="true" className="text-lg leading-none">
            +
          </span>
        ) : (
          '+'
        )}
      </button>
    </div>
  );
}
