import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// /api calls are proxied to the backend, so no CORS setup is needed.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': process.env.BACKEND_URL || 'http://localhost:4000' },
  },
});
