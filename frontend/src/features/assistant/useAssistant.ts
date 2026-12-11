import { useEffect, useRef, useState } from 'react';
import { experimental_streamedQuery as streamedQuery, useQuery } from '@tanstack/react-query';
import { streamAssistant, type AssistantEvent, type AssistantRequest } from '../../api/assistant.ts';
import { assistantKey, isLongEnough } from './assistantKey.ts';
import { applyEvent, EMPTY_RUN, type AssistantRun } from './assistantRun.ts';
import { assistantQueryKey } from './queryKeys.ts';

const PAUSE_MS = 750;
const REUSE_MS = 120_000;

/**
 * Asks the assistant about the search text, after a pause or on Enter, and gives the run to show for it, or `null`
 * while that text has not been asked (directory-assistant spec, "Assistant runs"; add-directory-assistant design D-28).
 */
export function useAssistant(searchText: string) {
  const [asked, setAsked] = useState({ key: '', text: '' });
  const triggerRef = useRef<AssistantRequest['trigger']>('pause');
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const { data, isError, isFetching, isStale, refetch } = useQuery({
    queryKey: assistantQueryKey(asked.key),
    // Each event of the stream updates the cached run. A new key aborts the request of the old one, through the signal.
    queryFn: (context) =>
      streamedQuery<AssistantEvent, AssistantRun>({
        streamFn: ({ signal }) => streamAssistant({ question: asked.text, trigger: triggerRef.current }, signal),
        reducer: applyEvent,
        initialValue: EMPTY_RUN,
        refetchMode: 'reset',
      })(context),
    enabled: asked.key !== '',
    // An answer is reused for 2 minutes. A run aborted halfway stays in the cache, and is never reused.
    staleTime: (query) => (query.state.data?.final ? REUSE_MS : 0),
    gcTime: REUSE_MS,
    // No run starts by itself. With any other network mode, one asked with no connection would start when it comes back.
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  });

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const ask = (text: string, trigger: AssistantRequest['trigger']) => {
    const key = assistantKey(text);
    if (!isLongEnough(key)) {
      return;
    }
    triggerRef.current = trigger;
    if (key !== asked.key) {
      setAsked({ key, text });
    } else if (isStale && !isFetching) {
      // The run failed, or answered more than 2 minutes ago.
      void refetch();
    }
  };

  const isAsked = asked.key !== '' && asked.key === assistantKey(searchText);
  return {
    run: isAsked ? (data ?? EMPTY_RUN) : null,
    isError: isAsked && isError,
    onTextChange: (text: string) => {
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => ask(text, 'pause'), PAUSE_MS);
    },
    onEnter: () => {
      clearTimeout(timerRef.current);
      ask(searchText, 'enter');
    },
  };
}
