import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CatalogChangedError, saveProductPhoto, uploadPhoto } from '../../api/productPhoto.ts';
import { catalogQueryKey } from './queryKeys.ts';

/** What saving a product photo needs: the prepared JPEG, the products shown as one, and the admin key. */
export interface ProductPhotoInput {
  photo: Blob;
  productIds: readonly string[];
  adminKey: string;
}

/**
 * Stores a photo and gives it to the products of `businessId` (business-editing spec, "Product photo control";
 * add-product-photos design D-21, D-27). The catalog the API returns goes straight to the query cache, so the
 * products keep their ids and the order is kept. When the catalog was published again meanwhile, it is loaded again,
 * so the next attempt uses the current products. Mutations do not retry: the admin decides to try again.
 */
export function useSaveProductPhoto(businessId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ photo, productIds, adminKey }: ProductPhotoInput) => {
      const name = await uploadPhoto({ photo, adminKey });
      return saveProductPhoto({ businessId, productIds, photo: name, adminKey });
    },
    onSuccess: (catalog) => {
      queryClient.setQueryData(catalogQueryKey(businessId), catalog);
    },
    // Not awaited, so the error shows at once while the catalog loads again.
    onError: (error) => {
      if (error instanceof CatalogChangedError) {
        void queryClient.invalidateQueries({ queryKey: catalogQueryKey(businessId) });
      }
    },
  });
}
