import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isBacnet } from '@/features/communication';
import { loadEquipmentData, saveEquipmentData } from './equipment-store';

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
    equipment: [{ id: 'e', name: '自訂', subsystemId: 'hvac', pageId: '1F' }],
    points: [],
  };

  it('v18 的能源管理設備改為不指定頁面，其他設備不變', () => {
    store.set(
      'scada-preview-io-v18',
      JSON.stringify({
        ...previous,
        equipment: [
          ...previous.equipment,
          { id: 'm1', name: 'B1 電表', subsystemId: 'energy', pageId: '3F' },
        ],
      }),
    );
    expect(loadEquipmentData().equipment).toEqual([
      previous.equipment[0],
      { id: 'm1', name: 'B1 電表', subsystemId: 'energy', pageId: '' },
    ]);
  });

  it('舊版儲存的設備頁面欄位 floorId 讀取時改為 pageId', () => {
    store.set(
      'scada-preview-io-v19',
      JSON.stringify({
        ...previous,
        equipment: [
          { id: 'e', name: '自訂', subsystemId: 'hvac', floorId: '1F' },
        ],
      }),
    );
    expect(loadEquipmentData().equipment).toStrictEqual([
      { id: 'e', name: '自訂', subsystemId: 'hvac', pageId: '1F' },
    ]);
  });

  it('v18 以 floorId 儲存的能源管理設備，轉換後仍改為不指定頁面', () => {
    store.set(
      'scada-preview-io-v18',
      JSON.stringify({
        ...previous,
        equipment: [
          { id: 'e', name: '自訂', subsystemId: 'hvac', floorId: '1F' },
          { id: 'm1', name: 'B1 電表', subsystemId: 'energy', floorId: '3F' },
        ],
      }),
    );
    expect(
      loadEquipmentData()
        .equipment.filter(({ id }) => id === 'e' || id === 'm1')
        .map(({ id, pageId }) => ({ id, pageId })),
    ).toEqual([
      { id: 'e', pageId: '1F' },
      { id: 'm1', pageId: '' },
    ]);
  });

  it('舊版完整資料儲存時，模組與位址改存到通訊資料，讀回內容不變', () => {
    store.set('scada-preview-io-v19', JSON.stringify(previous));
    const loaded = loadEquipmentData();
    saveEquipmentData(loaded);
    expect(JSON.parse(store.get('scada-preview-communication-v1')!)).toEqual({
      modules: loaded.modules,
      addresses: loaded.addresses,
    });
    expect(
      Object.keys(JSON.parse(store.get('scada-preview-equipment-v1')!)),
    ).toEqual(['equipment', 'points']);
    store.delete('scada-preview-io-v19');
    expect(loadEquipmentData()).toEqual(loaded);
  });

  it('通訊資料與設備資料分開保存時合併讀取', () => {
    const communication = {
      modules: previous.modules,
      addresses: [
        { id: 'a', moduleId: 'm', area: 'coil', offset: 0, note: '' },
      ],
    };
    const equipment = { equipment: previous.equipment, points: [] };
    store.set('scada-preview-communication-v1', JSON.stringify(communication));
    store.set('scada-preview-equipment-v1', JSON.stringify(equipment));
    expect(loadEquipmentData()).toEqual({ ...communication, ...equipment });
  });

  it('示範資料的能源管理設備不指定頁面', () => {
    expect(
      loadEquipmentData()
        .equipment.filter((item) => item.subsystemId === 'energy')
        .map((item) => item.pageId),
    ).toEqual(['', '', '']);
  });

  it('保留 v13 的設定，只補上 BACnet 設備與多迴路表的模組', () => {
    store.set('scada-preview-io-v13', JSON.stringify(previous));
    const data = loadEquipmentData();
    expect(data.modules[0]).toEqual(previous.modules[0]);
    const added = data.modules.slice(1);
    expect(added.some(isBacnet)).toBe(true);
    expect(added.filter((item) => !isBacnet(item)).map(({ id }) => id)).toEqual(
      ['pm-10', 'wm-10', 'th-01', 'fi-02', 'fw-01'],
    );
    expect(data.addresses.length).toBeGreaterThan(0);
    expect(data.equipment).toEqual(previous.equipment);
    expect(data.points).toEqual([]);
  });

  it('保留 v14 的設定，只補上多迴路電表與水表的模組', () => {
    store.set('scada-preview-io-v14', JSON.stringify(previous));
    const data = loadEquipmentData();
    expect(data.modules.map(({ id }) => id)).toEqual([
      'm',
      'pm-10',
      'wm-10',
      'th-01',
      'fi-02',
      'fw-01',
    ]);
    expect(data.equipment).toEqual(previous.equipment);
    expect(data.points).toEqual([]);
  });

  it('v15 的 3F 已有空調設備時補上溫濕度感測器，原設定不變', () => {
    const equipment = [{ ...previous.equipment[0], pageId: '3F' }];
    store.set(
      'scada-preview-io-v15',
      JSON.stringify({ ...previous, equipment }),
    );
    const data = loadEquipmentData();
    expect(data.equipment[0]).toEqual(equipment[0]);
    expect(data.equipment[1]).toMatchObject({ id: 'th-3f', pinned: true });
    expect(data.points.map(({ unit }) => unit)).toEqual(['℃', '%RH']);
  });

  it('v17 的消防設備依名稱區分受信總機，並補上泵浦與水箱', () => {
    const fire = (id: string, name: string) => ({
      id,
      name,
      subsystemId: 'fire',
      pageId: '3F',
    });
    store.set(
      'scada-preview-io-v17',
      JSON.stringify({
        ...previous,
        equipment: [fire('a', '消防受信總機'), fire('b', '灑水泵浦')],
      }),
    );
    expect(
      loadEquipmentData().equipment.map(({ name, firePanel }) => [
        name,
        firePanel,
      ]),
    ).toEqual([
      ['消防受信總機', true],
      ['灑水泵浦', false],
      ['消防泵浦 FP-01', undefined],
      ['消防水箱 FT-01', undefined],
    ]);
  });

  it('儲存後不再重複補上已刪除的設備', () => {
    store.set('scada-preview-io-v13', JSON.stringify(previous));
    saveEquipmentData({ ...loadEquipmentData(), modules: [], addresses: [] });
    expect(loadEquipmentData().modules).toEqual([]);
  });
});
