import { useQuery } from '@tanstack/react-query';
import { CatalogNotFoundError, fetchCatalog } from '../../api/catalog.ts';
import { catalogQueryKey } from './queryKeys.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a store page address holds a business id the API can answer (directory spec, "Store page states"). */
export function isBusinessId(id: string): boolean {
  return UUID.test(id);
}

// directory spec, "Store page states": a load is retried like the directory's list (2 times), except when
// the business is not found, which shows at once (add-store-page design D-7).
const MAX_RETRIES = 2;

function shouldRetry(failureCount: number, error: Error): boolean {
  return !(error instanceof CatalogNotFoundError) && failureCount < MAX_RETRIES;
}

// The only place that calls the catalog API. An id that is not a UUID is never sent.
export function useCatalog(businessId: string) {
  return useQuery({
    queryKey: catalogQueryKey(businessId),
    queryFn: () => fetchCatalog(businessId),
    enabled: isBusinessId(businessId),
    retry: shouldRetry,
  });
}
