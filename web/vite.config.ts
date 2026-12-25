import { defineConfig } from 'vite';

// 開發時把後端請求轉給本機 SCADA 後端（預設為 launchSettings 的 http 位址），可用 SCADA_BACKEND 指定。
const backend = process.env.SCADA_BACKEND ?? 'http://localhost:50193';

// 路徑別名定義在 tsconfig.json 的 paths（@/ → src/），Vite 與 Vitest 直接沿用
export default defineConfig({
  resolve: { tsconfigPaths: true },
  server: {
    proxy: {
      '/api': { target: backend },
      '/hubs': { target: backend, ws: true },
    },
  },
});
