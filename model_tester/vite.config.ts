import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Optional escape hatch for CORS: uncomment and use base URL "/lmstudio/v1"
    // in the config panel. Requests then go through Vite's dev server instead
    // of straight from the browser, which sidesteps CORS entirely.
    // proxy: {
    //   '/lmstudio': {
    //     target: 'http://localhost:1234',
    //     changeOrigin: true,
    //     rewrite: (p) => p.replace(/^\/lmstudio/, ''),
    //   },
    // },
  },
});
