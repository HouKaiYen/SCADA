import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isBacnet } from './io';
import { loadIo, saveIo } from './io-store';

describe('預覽資料升版', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const previous = {
    modules: [
      { id: 'm', connectionId: 'c', name: '自訂', unitId: 1, online: true },
    ],
    addresses: [],
    equipment: [{ id: 'e', name: '自訂', subsystemId: 'hvac', floorId: '1F' }],
    points: [],
  };

  it('保留上一版的設定，只補上 BACnet 設備與物件', () => {
    store.set('scada-preview-io-v13', JSON.stringify(previous));
    const data = loadIo();
    expect(data.modules[0]).toEqual(previous.modules[0]);
    expect(data.modules.slice(1).every(isBacnet)).toBe(true);
    expect(data.modules.length).toBeGreaterThan(1);
    expect(data.addresses.length).toBeGreaterThan(0);
    expect(data.equipment).toEqual(previous.equipment);
    expect(data.points).toEqual([]);
  });

  it('儲存後不再重複補上已刪除的設備', () => {
    store.set('scada-preview-io-v13', JSON.stringify(previous));
    saveIo({ ...loadIo(), modules: [], addresses: [] });
    expect(loadIo().modules).toEqual([]);
  });
});
