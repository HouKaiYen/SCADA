import { defineConfig } from 'vite';

// 路徑別名定義在 tsconfig.json 的 paths（@/ → src/），Vite 與 Vitest 直接沿用
export default defineConfig({
  resolve: { tsconfigPaths: true },
});
