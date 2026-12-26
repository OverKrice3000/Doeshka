import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // The app lives under a subpath, so all paths are relative.
  base: './',
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
});
