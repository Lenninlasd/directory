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
}

// directory spec, "Store page quantities": a round "+" while the row is not in the order, and "−", the units, and "+"
// once it is. The "+" is the same element in both states, so focus can stay on it.
export function QuantityControl({ productTitle, units, onAdd, onRemove, compact = false }: QuantityControlProps) {
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const isInOrder = units > 0;
  const size = compact ? 'size-9 text-lg pointer-coarse:size-11 pointer-coarse:text-xl' : 'size-11 text-xl';
  const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-espresso';
  const pillButton = `grid ${size} place-items-center rounded-full leading-none transition-colors hover:bg-cream/15 ${focusRing}`;
  const roundButton = `grid ${size} place-items-center rounded-full border border-espresso/30 bg-paper leading-none text-espresso transition-colors hover:border-espresso hover:bg-espresso hover:text-cream ${focusRing}`;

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
          <button type="button" onClick={removeOne} aria-label={strings.removeUnitLabel(productTitle)} className={pillButton}>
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
        onClick={onAdd}
        aria-label={strings.addUnitLabel(productTitle)}
        className={isInOrder ? pillButton : roundButton}
      >
        +
      </button>
    </div>
  );
}
