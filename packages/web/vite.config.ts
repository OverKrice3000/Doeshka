import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Приложение живёт на подстранице, поэтому все пути относительные.
  base: './',
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
});
