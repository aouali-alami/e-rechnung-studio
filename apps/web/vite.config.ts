import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = process.env.VITE_API_PROXY ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/graphql': { target: api, ws: true, changeOrigin: true },
      '/auth': { target: api, changeOrigin: true },
      '/v1': { target: api, changeOrigin: true },
    },
  },
  // The workspace packages are CommonJS builds; let Vite pre-bundle them.
  optimizeDeps: { include: ['@erechnung/einvoice', '@erechnung/shared'] },
  build: {
    commonjsOptions: { include: [/node_modules/, /packages[\\/](einvoice|shared)[\\/]dist/] },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
} as Parameters<typeof defineConfig>[0]);
