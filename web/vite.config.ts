import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 本地开发：默认代理到本地后端的 3399（local\run-local.ps1 起的那个端口）。
// 要换后端地址，启动前设环境变量：$env:VITE_BACKEND='http://127.0.0.1:3000'
const backend = process.env.VITE_BACKEND || 'http://127.0.0.1:3399';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: true
      }
    }
  },
  css: {
    preprocessorOptions: {
      less: {
        javascriptEnabled: true
      }
    }
  }
});
