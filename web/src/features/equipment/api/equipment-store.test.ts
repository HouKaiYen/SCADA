import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyModbusState } from '@/features/communication';
import { emptyAlarm, type Equipment, type Point } from '../model/equipment';
import { applyEquipmentState } from './equipment-snapshot';
import { loadEquipmentData, saveEquipmentData } from './equipment-store';
import * as sync from './equipment-sync';

const store = new Map<string, string>();
const equipment: Equipment = {
  id: 'e1',
  name: 'AHU-01',
  subsystemId: 'hvac',
  pageId: 'pg',
};
const point: Point = {
  id: 'p1',
  addressId: 'a1',
  equipmentId: 'e1',
  pointName: '運轉',
  writable: false,
  decode: { kind: 'bit' },
  offText: '停止',
  onText: '運轉',
  unit: '',
  alarm: emptyAlarm,
};

beforeEach(() => {
  store.clear();
  applyModbusState({ connections: [], modules: [], addresses: [] });
  applyEquipmentState({ equipment: [], points: [], revisions: {} });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('設備與點位的資料', () => {
  it('沒有任何資料時為空白，不再預設示範資料', () => {
    expect(loadEquipmentData()).toEqual({
      modules: [],
      addresses: [],
      equipment: [],
      points: [],
    });
  });

  it('讀取伺服器的設備與點位，並併入瀏覽器暫存的額外欄位', () => {
    applyEquipmentState({
      equipment: [equipment],
      points: [point],
      revisions: { e1: 2 },
    });
    store.set(
      'scada-preview-equipment-extras-v1',
      JSON.stringify({
        equipment: {
          e1: {
            alarmTarget: { kind: 'page', subsystemId: 'hvac', pageId: 'pg' },
          },
        },
        points: { p1: { meterItem: 'power' } },
      }),
    );
    const data = loadEquipmentData();
    expect(data.equipment[0]).toMatchObject({
      id: 'e1',
      alarmTarget: { kind: 'page' },
    });
    expect(data.points[0]).toMatchObject({ id: 'p1', meterItem: 'power' });
  });

  it('通訊資料取自伺服器的模組與位址', () => {
    applyModbusState({
      connections: [],
      modules: [
        { id: 'm', connectionId: 'c', name: 'IO-1', unitId: 1, online: true },
      ],
      addresses: [
        { id: 'a', moduleId: 'm', area: 'coil', offset: 0, note: '' },
      ],
    });
    expect(loadEquipmentData()).toMatchObject({
      modules: [{ id: 'm' }],
      addresses: [{ id: 'a' }],
    });
  });

  it('瀏覽器舊暫存的出現頁面不再讀取', () => {
    const old = [{ subsystemId: 'safety', pageId: 'old' }];
    store.set(
      'scada-preview-equipment-extras-v1',
      JSON.stringify({
        equipment: { e1: { placements: old } },
        points: { p1: { placements: old, meterItem: 'power' } },
      }),
    );
    applyEquipmentState({
      equipment: [equipment],
      points: [point],
      revisions: {},
    });
    const data = loadEquipmentData();
    expect(data.equipment[0].placements).toBeUndefined();
    expect(data.points[0]).toMatchObject({ meterItem: 'power' });
    expect(data.points[0].placements).toBeUndefined();
  });

  it('儲存時暫存待送出的修改（離開欄位時才送伺服器），額外欄位與 BACnet 資料存在瀏覽器', () => {
    const queue = vi
      .spyOn(sync, 'stageEquipmentSync')
      .mockImplementation(() => undefined);
    saveEquipmentData({
      modules: [],
      addresses: [],
      equipment: [
        {
          ...equipment,
          placements: [{ subsystemId: 'safety', pageId: 'pg2' }],
        },
      ],
      points: [{ ...point, meterItem: 'power' }],
    });
    expect(queue).toHaveBeenCalledOnce();
    // 出現的頁面由伺服器保存，隨修改一起送出
    expect(queue.mock.calls[0][0].equipment[0].placements).toEqual([
      { subsystemId: 'safety', pageId: 'pg2' },
    ]);
    expect(JSON.parse(store.get('scada-preview-equipment-extras-v1')!)).toEqual(
      { equipment: {}, points: { p1: { meterItem: 'power' } } },
    );
    expect(JSON.parse(store.get('scada-preview-bacnet-v1')!)).toEqual({
      modules: [],
      addresses: [],
    });
  });
});
