// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import {
  loadExtras,
  mergeExtras,
  saveExtras,
  splitExtras,
} from './equipment-extras-store';
import { fromPointBody, toPointBody } from './point-mapping';
import { toScreenSnapshot } from './screen-source';
import type { Equipment, EquipmentData } from '../model/equipment';
import { copyEquipment } from '../model/equipment-copy';

const key = 'scada-preview-equipment-extras-v1';
afterEach(() => localStorage.clear());

const page = { kind: 'page', subsystemId: 'fire', pageId: 'f' } as const;
const locate = { kind: 'locate', subsystemId: null, pageId: null };
const body = {
  id: 'p',
  name: '故障',
  addressId: 'a',
  decode: { mode: 'direct' },
};

it('點位的跳轉目標由伺服器讀寫', () => {
  const point = fromPointBody({ ...body, alarmTarget: locate }, 'e');
  expect(point.alarmTarget).toEqual({ kind: 'locate' });
  expect(toPointBody(point)).toMatchObject({ alarmTarget: locate });
  expect(toPointBody({ ...point, alarmTarget: page })).toMatchObject({
    alarmTarget: page,
  });
  expect(toPointBody(fromPointBody(body, 'e'))).toMatchObject({
    alarmTarget: null,
  });
});

it('監控畫面帶出設備的跳轉目標與攝影機調整', () => {
  const cameras = { include: ['c1'], exclude: [] };
  const { equipment } = toScreenSnapshot({
    equipment: [
      {
        id: 'e',
        name: '泵',
        subsystemId: 'energy',
        pageId: null,
        alarmTarget: { kind: 'page', subsystemId: 'energy', pageId: null },
        alarmCameras: cameras,
        points: [],
      },
    ],
    samples: [],
    arming: [],
  });
  expect(equipment[0]).toMatchObject({
    alarmTarget: { kind: 'page', subsystemId: 'energy', pageId: '' },
    alarmCameras: cameras,
  });
});

it('瀏覽器裡的舊跳轉目標不再套用，也不刪除', () => {
  const legacy = {
    equipment: { e: { alarmTarget: page, alarmCameras: { include: ['c'] } } },
    points: { p: { alarmTarget: page } },
  };
  localStorage.setItem(key, JSON.stringify(legacy));
  const equipment = { id: 'e', name: '泵' } as Equipment;
  const point = fromPointBody(body, 'e');
  const merged = mergeExtras({ equipment: [equipment], points: [point] });
  expect(merged.equipment[0].alarmTarget).toBeUndefined();
  expect(merged.points[0].alarmTarget).toBeUndefined();

  const { core, extras } = splitExtras({
    equipment: [{ ...equipment, alarmTarget: page }],
    points: [],
  });
  expect(core.equipment[0].alarmTarget).toEqual(page);
  saveExtras(extras);
  expect(loadExtras()).toMatchObject(legacy);
});

it('複製設備時不沿用指定頁面，只沿用警報位置畫面', () => {
  const data = {
    equipment: [{ id: 'e', name: '泵', alarmTarget: page }],
    points: [
      {
        ...fromPointBody(body, 'e'),
        alarmTarget: { kind: 'locate' } as const,
      },
    ],
    addresses: [],
  } as unknown as EquipmentData;
  let next = 0;
  const copy = copyEquipment(
    data,
    'e',
    { name: '泵 2', pageId: 'g', offset: 8 },
    () => `c${next++}`,
  );
  expect(copy.equipment?.alarmTarget).toBeUndefined();
  expect(copy.data.points[1].alarmTarget).toEqual({ kind: 'locate' });
});
