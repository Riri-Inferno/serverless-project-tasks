import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // どのコミットの画面かを埋め込む（GitHub Actions では GITHUB_SHA が入る）
  define: { __APP_VERSION__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'local') },
  server: {
    host: true,
    port: 5173,
    // /api は API に転送する（AWS では CloudFront が同じ役をする）。compose の中では API_URL=http://api:3000
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:3000' },
    // Docker for Mac ではファイルの変更通知がコンテナに届かないので、compose の中ではポーリングで見張る
    watch: process.env.VITE_USE_POLLING ? { usePolling: true, interval: 300 } : undefined,
  },
});
