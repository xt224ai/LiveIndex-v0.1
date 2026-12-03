import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base 用相对路径，方便日后部署到 GitHub Pages 子路径
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    watch: {
      // tsx 跑脚本时会在 scripts/ 下创建临时目录（Windows 上有文件锁），
      // 数据目录也不需要 HMR（运行时按 URL 拉取）——都从监听中排除，避免 EBUSY 崩溃
      ignored: ['**/scripts/.*.tmpdir/**', '**/data/**', '**/dist/**'],
    },
  },
});
