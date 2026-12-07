import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' 让产物使用相对路径，
// 可以直接放到 GitHub Pages 子路径 / Vercel / 任意静态目录。
// 注意：若未来引入 react-router，需要改成 '/仓库名/' 并配置 basename。
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    // 微信内置浏览器（X5 / 旧 WKWebView）兜底，避免 ?. 之类语法直接白屏
    target: ['es2019', 'chrome87', 'safari14'],
    cssCodeSplit: false,
  },
  server: {
    host: true,
    port: 5173,
  },
});
