import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// During development the API server runs on :8080 (npm run dev:server in the project root).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8080', '/uploads': 'http://localhost:8080' },
    fs: { allow: ['..'] }, // lets the client import ../shared/pricing.js
  },
});
