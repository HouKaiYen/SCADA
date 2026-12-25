import type { TileDisplay } from '../model/point-board';

export const displayNames: Record<TileDisplay, string> = {
  icon: '圖示',
  name: '圖示＋名稱',
  status: '圖示＋名稱＋狀態',
  card: '卡片（可操作）',
};
export const displays = Object.keys(displayNames) as TileDisplay[];
