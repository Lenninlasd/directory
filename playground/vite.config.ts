import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  // Same proxy as frontend/vite.config.ts; both come from an uncommitted `.env.development.local`.
  const { DEV_API_URL: devApiUrl, DEV_ASSISTANT_URL: devAssistantUrl } = loadEnv(mode, '.', 'DEV_');

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5174,
      proxy: {
        ...(devApiUrl && { '/businesses': { target: devApiUrl, changeOrigin: true } }),
        ...(devAssistantUrl && { '/assistant': { target: devAssistantUrl, changeOrigin: true } }),
      },
    },
  };
});
