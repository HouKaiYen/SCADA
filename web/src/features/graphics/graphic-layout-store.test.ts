import { beforeEach, expect, test, vi } from 'vitest';
import { loadGraphicLayout, saveGraphicLayout } from './graphic-layout-store';

const third = { id: '3F', name: '3F' };
const fourth = { id: '4F', name: '4F' };

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
});

test('標記文字預設不顯示', () => {
  expect(loadGraphicLayout('power', third).showLabels).toBe(false);
});

test('標記文字套用到同子系統的所有頁面，不影響其他子系統', () => {
  saveGraphicLayout('power', third, {
    ...loadGraphicLayout('power', third),
    showLabels: true,
  });
  expect(loadGraphicLayout('power', fourth).showLabels).toBe(true);
  expect(loadGraphicLayout('hvac', third).showLabels).toBe(false);
});

test('關閉標記文字後儲存，重新載入仍為關閉', () => {
  const layout = loadGraphicLayout('power', third);
  saveGraphicLayout('power', third, { ...layout, showLabels: true });
  saveGraphicLayout('power', third, { ...layout, showLabels: false });
  expect(loadGraphicLayout('power', third).showLabels).toBe(false);
});

test('頁面改名後保留標記位置', () => {
  const positions = { 'ahu-01': { x: 10, y: 20 } };
  saveGraphicLayout('power', third, {
    ...loadGraphicLayout('power', third),
    positions,
  });
  const renamed = { id: '3F', name: 'A棟 3F' };
  expect(loadGraphicLayout('power', renamed).positions).toEqual(positions);
});
