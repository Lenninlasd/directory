/** The query key of a business's catalog (add-store-page design D-7). */
export function catalogQueryKey(businessId: string) {
  return ['catalog', businessId] as const;
}
