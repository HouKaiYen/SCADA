import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGroups } from './alarm-store';

describe('警報群組的預覽資料', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('舊版儲存的群組頁面欄位 floorId 讀取時改為 pageId', () => {
    const group = { id: 'g', name: '3F 火警', level: '重大', members: ['a'] };
    store.set(
      'scada-preview-alarm-groups',
      JSON.stringify([
        { ...group, floorId: '3F' },
        { ...group, id: 'h' },
      ]),
    );
    expect(loadGroups([], [])).toStrictEqual([
      { ...group, pageId: '3F' },
      { ...group, id: 'h' },
    ]);
  });
});
