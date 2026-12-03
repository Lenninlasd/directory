interface StepperProps {
  label: string;
  units: number;
  onChange: (by: number) => void;
}

/** − units +, with 44px targets. The − and the count appear once there is at least one unit. */
export function Stepper({ label, units, onChange }: StepperProps) {
  const button = 'grid size-11 place-items-center rounded-full border border-stone-300 bg-white text-xl leading-none';
  return (
    <div className="flex shrink-0 items-center gap-1">
      {units > 0 && (
        <>
          <button onClick={() => onChange(-1)} aria-label={`Quitar uno: ${label}`} className={button}>
            −
          </button>
          <span className="w-7 text-center font-medium tabular-nums">{units}</span>
        </>
      )}
      <button onClick={() => onChange(1)} aria-label={`Agregar ${label}`} className={button}>
        +
      </button>
    </div>
  );
}
