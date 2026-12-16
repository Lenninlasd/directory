import { useRouterState } from '@tanstack/react-router';

/**
 * True when the address has the `admin` query parameter, with or without a value
 * (business-editing spec, "Admin mode"; design D-13). `search` is the query string, with its `?`.
 */
export function isAdminMode(search: string): boolean {
  return new URLSearchParams(search).has('admin');
}

/** Whether the page is in admin mode, from the router's address (edit-hours-on-store-page design D-1). */
export function useAdminMode(): boolean {
  return useRouterState({ select: (state) => isAdminMode(state.location.searchStr) });
}

/**
 * The search of a link between the directory and a store page, which keeps admin mode: a router link carries only the
 * search it is given (edit-hours-on-store-page design D-2).
 */
export function adminSearch(adminMode: boolean): { admin?: string } {
  return adminMode ? { admin: '' } : {};
}
