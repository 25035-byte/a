import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwind()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { target: 'es2022' },
  // `vercel dev` serves /api in development; the local test backend serves it for end-to-end tests
  server: { proxy: process.env.TEST_BACKEND ? { '/api': process.env.TEST_BACKEND } : undefined },
  preview: { proxy: process.env.TEST_BACKEND ? { '/api': process.env.TEST_BACKEND } : undefined },
});
