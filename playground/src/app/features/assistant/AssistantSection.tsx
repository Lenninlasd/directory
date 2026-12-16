import { strings } from '../../strings.ts';
import type { AssistantRun } from './assistantRun.ts';

interface AssistantSectionProps {
  /** The run for the search text, or `null` while it has not been asked. */
  run: AssistantRun | null;
  /** Whether that run failed. */
  isError: boolean;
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

/**
 * What the assistant says about the search text (directory-assistant spec, "Assistant section"). The businesses it cites
 * are tiles of the results under it, and its minimum height keeps a short answer from pushing them down.
 */
export function AssistantSection({ run, isError }: AssistantSectionProps) {
  const endText = finalText(run, isError);

  return (
    <section aria-label={strings.assistantLabel} className="min-h-18 px-4">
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
    </section>
  );
}
