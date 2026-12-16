import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { App } from './app/App.tsx';
import { createQueryClient } from './app/queryClient.ts';
import { createAppRouter } from './app/router.tsx';
import { SandboxBar } from './sandbox/SandboxBar.tsx';
import './app/index.css';

// Same as frontend/src/main.tsx, plus the sandbox bar.
const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('Root element #root not found');
}

window.history.scrollRestoration = 'manual';

const queryClient = createQueryClient();
const router = createAppRouter();

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App router={router} />
      <SandboxBar />
    </QueryClientProvider>
  </StrictMode>,
);
