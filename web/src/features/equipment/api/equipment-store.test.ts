import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyModbusState } from '@/features/communication';
import { loadEquipmentData, saveEquipmentData } from './equipment-store';

describe('預覽資料升版', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    applyModbusState({ connections: [], modules: [], addresses: [] });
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

  it('儲存時設備與點位存在瀏覽器，Modbus 的模組與位址不寫入瀏覽器', () => {
    store.set('scada-preview-io-v19', JSON.stringify(previous));
    saveEquipmentData(loadEquipmentData());
    expect(
      Object.keys(JSON.parse(store.get('scada-preview-equipment-v1')!)),
    ).toEqual(['equipment', 'points']);
    expect(JSON.parse(store.get('scada-preview-bacnet-v1')!)).toEqual({
      modules: [],
      addresses: [],
    });
    store.delete('scada-preview-io-v19');
    expect(loadEquipmentData().equipment).toEqual(previous.equipment);
  });

  it('通訊資料取自伺服器，與瀏覽器的設備資料合併讀取', () => {
    applyModbusState({
      connections: [],
      modules: [
        { id: 'm', connectionId: 'c', name: 'IO-1', unitId: 1, online: true },
      ],
      addresses: [
        { id: 'a', moduleId: 'm', area: 'coil', offset: 0, note: '' },
      ],
    });
    const equipment = { equipment: previous.equipment, points: [] };
    store.set('scada-preview-equipment-v1', JSON.stringify(equipment));
    expect(loadEquipmentData()).toMatchObject({
      modules: [{ id: 'm' }],
      addresses: [{ id: 'a' }],
      ...equipment,
    });
  });

  it('沒有儲存過時為空白，不再預設示範資料', () => {
    expect(loadEquipmentData()).toEqual({
      modules: [],
      addresses: [],
      equipment: [],
      points: [],
    });
  });

  it('舊版預覽資料中的模組與位址不再讀取，只沿用設備與點位', () => {
    store.set('scada-preview-io-v13', JSON.stringify(previous));
    const data = loadEquipmentData();
    expect(data.modules).toEqual([]);
    expect(data.addresses).toEqual([]);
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
});
