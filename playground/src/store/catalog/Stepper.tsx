interface StepperProps {
  label: string;
  units: number;
  onChange: (by: number) => void;
}

/** A round + that turns into an espresso pill (− units +) once there is one unit. 44px targets. */
export function Stepper({ label, units, onChange }: StepperProps) {
  if (units === 0) {
    return (
      <button
        onClick={() => onChange(1)}
        aria-label={`Agregar ${label}`}
        className="grid size-11 shrink-0 place-items-center rounded-full border border-espresso/30 bg-paper text-xl leading-none text-espresso transition-colors duration-200 hover:border-espresso hover:bg-espresso hover:text-cream"
      >
        +
      </button>
    );
  }

  const button = 'grid size-11 place-items-center rounded-full text-xl leading-none transition-colors hover:bg-white/15';
  return (
    <div className="flex shrink-0 items-center rounded-full bg-espresso text-cream motion-safe:animate-pop">
      <button onClick={() => onChange(-1)} aria-label={`Quitar uno: ${label}`} className={button}>
        −
      </button>
      {/* The key replays the pop each time the count changes. */}
      <span key={units} className="w-6 text-center font-semibold tabular-nums motion-safe:animate-pop">
        {units}
      </span>
      <button onClick={() => onChange(1)} aria-label={`Agregar ${label}`} className={button}>
        +
      </button>
    </div>
  );
}
