import { defineConfig } from 'vite';

// Relative base so the build works from any folder on any static host.
export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  build: { target: 'es2020', chunkSizeWarningLimit: 800 },
  test: { include: ['tests/unit/**/*.test.js'] },
});
