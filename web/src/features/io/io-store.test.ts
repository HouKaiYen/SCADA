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

  it('保留 v13 的設定，只補上 BACnet 設備與多迴路表的模組', () => {
    store.set('scada-preview-io-v13', JSON.stringify(previous));
    const data = loadIo();
    expect(data.modules[0]).toEqual(previous.modules[0]);
    const added = data.modules.slice(1);
    expect(added.some(isBacnet)).toBe(true);
    expect(added.filter((item) => !isBacnet(item)).map(({ id }) => id)).toEqual(
      ['pm-10', 'wm-10', 'th-01'],
    );
    expect(data.addresses.length).toBeGreaterThan(0);
    expect(data.equipment).toEqual(previous.equipment);
    expect(data.points).toEqual([]);
  });

  it('保留 v14 的設定，只補上多迴路電表與水表的模組', () => {
    store.set('scada-preview-io-v14', JSON.stringify(previous));
    const data = loadIo();
    expect(data.modules.map(({ id }) => id)).toEqual([
      'm',
      'pm-10',
      'wm-10',
      'th-01',
    ]);
    expect(data.equipment).toEqual(previous.equipment);
    expect(data.points).toEqual([]);
  });

  it('v15 的 3F 已有空調設備時補上溫濕度感測器，原設定不變', () => {
    const equipment = [{ ...previous.equipment[0], floorId: '3F' }];
    store.set(
      'scada-preview-io-v15',
      JSON.stringify({ ...previous, equipment }),
    );
    const data = loadIo();
    expect(data.equipment[0]).toEqual(equipment[0]);
    expect(data.equipment[1]).toMatchObject({ id: 'th-3f', pinned: true });
    expect(data.points.map(({ unit }) => unit)).toEqual(['℃', '%RH']);
  });

  it('儲存後不再重複補上已刪除的設備', () => {
    store.set('scada-preview-io-v13', JSON.stringify(previous));
    saveIo({ ...loadIo(), modules: [], addresses: [] });
    expect(loadIo().modules).toEqual([]);
  });
});
