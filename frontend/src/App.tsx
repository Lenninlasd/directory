import { RouterProvider } from '@tanstack/react-router';
import type { AppRouter } from './router.tsx';

interface AppProps {
  /** Created once by main.tsx; tests pass one with a memory history (add-store-page design D-2). */
  router: AppRouter;
}

// The root route renders the directory, and the store route the store page (router.tsx). Each screen has its own
// main landmark, since the directory's sticky header sits outside its main (spec 003 AC-1.4).
export function App({ router }: AppProps) {
  return <RouterProvider router={router} />;
}
