/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  // DEV_API_URL and DEV_ASSISTANT_URL come from an uncommitted `.env.development.local` and have no VITE_ prefix,
  // so they never reach the client bundle. They point the dev server proxy at the `dev` API (Q-3) and at the
  // assistant's local server (add-directory-assistant design D-33).
  const { DEV_API_URL: devApiUrl, DEV_ASSISTANT_URL: devAssistantUrl } = loadEnv(mode, '.', 'DEV_');

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        ...(devApiUrl && { '/businesses': { target: devApiUrl, changeOrigin: true } }),
        ...(devAssistantUrl && { '/assistant': { target: devAssistantUrl, changeOrigin: true } }),
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./test/setup.ts'],
    },
  };
});
