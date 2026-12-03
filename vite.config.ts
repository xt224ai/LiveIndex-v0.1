import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base 用相对路径，方便日后部署到 GitHub Pages 子路径
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
});
