import { defineConfig } from 'vitest/config';

// 開發時把後端請求轉給本機 SCADA 後端（預設為 launchSettings 的 http 位址），可用 SCADA_BACKEND 指定。
const backend = process.env.SCADA_BACKEND ?? 'http://localhost:50193';

// 路徑別名定義在 tsconfig.json 的 paths（@/ → src/），Vite 與 Vitest 直接沿用
export default defineConfig({
  resolve: { tsconfigPaths: true },
  build: {
    rolldownOptions: {
      output: {
        // 樣式全部放在同一份並先載入，順序見 src/app/component-styles.ts
        codeSplitting: { groups: [{ name: 'styles', test: /\.css$/ }] },
      },
    },
  },
  // 畫面時間依瀏覽器時區顯示；測試固定用案場時區，結果不隨執行主機而變
  test: {
    env: { TZ: 'Asia/Taipei' },
    setupFiles: './src/shared/test/setup.ts',
  },
  server: {
    proxy: {
      '/api': { target: backend },
      '/hubs': { target: backend, ws: true },
    },
  },
});
