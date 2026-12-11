import { useId } from 'react';
import type { AssistantCardData } from '../../api/assistant.ts';
import type { Clock } from '../../clock.ts';
import { strings } from '../../strings.ts';
import { AssistantCard } from './AssistantCard.tsx';
import type { AssistantRun } from './assistantRun.ts';

interface AssistantSectionProps {
  /** The run for the search text, or `null` while it has not been asked. */
  run: AssistantRun | null;
  /** Whether that run failed. */
  isError: boolean;
  adminMode: boolean;
  clock: Clock;
  onOpen: (card: AssistantCardData, trigger: HTMLElement) => void;
}

/** The text a run ended with, or nothing until it ends. */
function finalText(run: AssistantRun | null, isError: boolean): string {
  if (isError) {
    return strings.assistantError;
  }
  switch (run?.final?.type) {
    case 'answer':
      return run.text;
    case 'fallback':
      return strings.assistantFallback;
    default:
      return '';
  }
}

/** What the assistant says about the search text (directory-assistant spec, "Assistant section"). */
export function AssistantSection({ run, isError, adminMode, clock, onOpen }: AssistantSectionProps) {
  const titleId = useId();
  const endText = finalText(run, isError);
  const cards = isError ? [] : (run?.final?.cards ?? []);

  return (
    <section aria-labelledby={titleId} className="mt-8 px-4">
      <h2 id={titleId} className="mb-3 text-xl font-bold tracking-tight text-ink">
        {strings.assistantTitle}
      </h2>
      {/* Screen readers get the answer here, once it ends. They skip the one on the screen, which grows word by word. */}
      <p role="status" className="sr-only">
        {endText}
      </p>
      {run === null ? (
        <p className="text-ink-muted">{strings.assistantInvitation}</p>
      ) : endText === '' && run.text === '' ? (
        <div aria-hidden="true">
          <p className="text-sm text-ink-muted">{strings.assistantActivities[run.activity]}</p>
          <div className="mt-3 max-w-xl space-y-2 motion-safe:animate-pulse">
            <div className="h-4 rounded bg-border" />
            <div className="h-4 w-2/3 rounded bg-border" />
          </div>
        </div>
      ) : (
        <p aria-hidden="true" className="max-w-prose whitespace-pre-line text-ink">
          {endText || run.text}
        </p>
      )}
      {cards.length > 0 && (
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <li key={card.id} className="min-w-0">
              <AssistantCard
                card={card}
                adminMode={adminMode}
                clock={clock}
                onOpen={(trigger) => onOpen(card, trigger)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
