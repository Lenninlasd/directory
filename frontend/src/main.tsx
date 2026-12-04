import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { App } from './App.tsx';
import { createQueryClient } from './queryClient.ts';
import { createAppRouter } from './router.tsx';
import './index.css';

const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('Root element #root not found');
}

// add-store-page design D-5: the directory restores its own scroll on the way back from a store page. The browser
// would restore it before React shows the directory again, at the wrong place. The router also sets this, as a side
// effect of its scroll option; it is set here so the app does not depend on that.
window.history.scrollRestoration = 'manual';

// The single QueryClient of the app (AGENTS.md, plan 001 section 5).
const queryClient = createQueryClient();
// Created once, with the browser's history (add-store-page design D-2).
const router = createAppRouter();

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
