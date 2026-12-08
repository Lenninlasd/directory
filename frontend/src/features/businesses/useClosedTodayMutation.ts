import { useMutation, useQueryClient } from '@tanstack/react-query';
import { saveClosedToday } from '../../api/closedToday.ts';
import { BUSINESSES_QUERY_KEY } from './queryKeys.ts';

/**
 * Closes a business for today or reopens it, then loads the list again so the tiles and the store page show it
 * (add-store-open-status design D-9). `onSuccess` returns the invalidation, so the mutation stays pending until the
 * list has been reloaded, like `useSaveOpeningHours`. Mutations do not retry: the admin decides to try again.
 */
export function useSaveClosedToday() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveClosedToday,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BUSINESSES_QUERY_KEY }),
  });
}
