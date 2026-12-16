import { useEffect, useState } from 'react';
import { FIRST_STEP, fullText, nextStep, stepDuration, typedText } from './typedExample.ts';

/**
 * Types the examples one after another, for a placeholder (add-directory-assistant design D-35). Once stopped, it is
 * the current example, complete. `examples` must be the same array on every render.
 */
export function useTypedExample(examples: readonly string[], isStopped: boolean): string {
  const [step, setStep] = useState(FIRST_STEP);

  useEffect(() => {
    if (isStopped) {
      return;
    }
    const timer = setTimeout(() => setStep(nextStep(examples, step)), stepDuration(examples, step));
    return () => clearTimeout(timer);
  }, [examples, step, isStopped]);

  return isStopped ? fullText(examples, step) : typedText(examples, step);
}
