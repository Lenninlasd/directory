/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  // DEV_API_URL, DEV_ASSISTANT_URL, and DEV_PHOTOS_URL come from an uncommitted `.env.development.local` and have no
  // VITE_ prefix, so they never reach the client bundle. They point the dev server proxy at the `dev` API (Q-3), at
  // the assistant's local server (add-directory-assistant design D-33), and at the `dev` site, which serves and stores
  // the product photos (add-product-photos design D-20).
  const {
    DEV_API_URL: devApiUrl,
    DEV_ASSISTANT_URL: devAssistantUrl,
    DEV_PHOTOS_URL: devPhotosUrl,
  } = loadEnv(mode, '.', 'DEV_');

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        ...(devApiUrl && { '/businesses': { target: devApiUrl, changeOrigin: true } }),
        ...(devAssistantUrl && { '/assistant': { target: devAssistantUrl, changeOrigin: true } }),
        ...(devPhotosUrl && { '/photos': { target: devPhotosUrl, changeOrigin: true } }),
      },
    },
    test: {
      // Two projects: the app in jsdom with the DOM stand-ins of setup.ts, and the Pages Functions of `functions/`
      // in Node, where they run on Cloudflare without a DOM (add-product-photos design D-5).
      projects: [
        {
          extends: true,
          test: {
            name: 'app',
            environment: 'jsdom',
            setupFiles: ['./test/setup.ts'],
            include: ['test/**/*.test.{ts,tsx}'],
            exclude: ['test/functions/**'],
          },
        },
        {
          extends: true,
          test: {
            name: 'functions',
            environment: 'node',
            include: ['test/functions/**/*.test.ts'],
          },
        },
      ],
    },
  };
});
