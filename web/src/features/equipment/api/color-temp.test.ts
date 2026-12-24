// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import type { EquipmentData } from '../model/equipment';
import { loadExtras, mergeExtras, splitExtras } from './equipment-extras-store';
import { lightingFromBody, lightingToBody } from './point-mapping';

const key = 'scada-preview-equipment-extras-v1';
beforeEach(() => localStorage.clear());

const stepless = {
  mode: 'stepless',
  pointId: 'temp',
  min: 0,
  max: 100,
  kelvinMin: 2700,
  kelvinMax: 6500,
} as const;

it('無段與按鍵色溫和伺服器內容互相轉換', () => {
  const lighting = lightingFromBody({
    switchPointId: 'sw',
    dimmer: null,
    colorTemp: { ...stepless, steps: [] },
  });
  expect(lighting).toEqual({ switchPointId: 'sw', colorTemp: stepless });
  expect(lightingToBody(lighting)?.colorTemp).toEqual(stepless);

  const steps = [
    { name: '暖光', value: 0, kelvin: 2700 },
    { name: '冷光', value: 100, kelvin: 6500 },
  ];
  const keyed = lightingFromBody({
    switchPointId: null,
    dimmer: null,
    colorTemp: { mode: 'steps', pointId: 'temp', steps },
  });
  expect(keyed?.colorTemp).toEqual({
    mode: 'steps',
    pointId: 'temp',
    steps: [
      { text: '暖光', value: 0, kelvin: 2700 },
      { text: '冷光', value: 100, kelvin: 6500 },
    ],
  });
  expect(lightingToBody(keyed)?.colorTemp).toEqual({
    mode: 'steps',
    pointId: 'temp',
    steps,
  });
  expect(lightingToBody({ switchPointId: 'sw' })?.colorTemp).toBeNull();
});

const lamp = { id: 'lamp', name: '燈', subsystemId: 'lighting', pageId: 'p' };
const data = (extra: object, points = ['temp']): EquipmentData =>
  ({
    equipment: [{ ...lamp, ...extra }],
    points: points.map((id) => ({
      id,
      equipmentId: 'lamp',
      decode: { kind: 'registers' },
    })),
  }) as never;
const storeOld = () =>
  localStorage.setItem(
    key,
    JSON.stringify({
      equipment: {
        // 最早的格式沒有對應色溫：寫入值就是色溫
        lamp: {
          colorTemp: {
            mode: 'stepless',
            pointId: 'temp',
            min: 2700,
            max: 6500,
          },
        },
      },
      points: {},
    }),
  );

it('瀏覽器裡的舊色溫設定併入照明設定，存檔後不再留在瀏覽器', () => {
  storeOld();
  const [merged] = mergeExtras(
    data({ lighting: { switchPointId: 'sw' } }),
  ).equipment;
  expect(merged.lighting).toEqual({
    switchPointId: 'sw',
    colorTemp: { ...stepless, min: 2700, max: 6500 },
  });
  const { core, extras } = splitExtras({ equipment: [merged], points: [] });
  expect(core.equipment[0].lighting?.colorTemp).toBeDefined();
  expect(extras.equipment).toEqual({});
});

it('從未設定功能格的舊設備併入色溫時，保留原本推算出的開關', () => {
  storeOld();
  const old = data({}, ['temp']);
  const sw = {
    id: 'sw',
    equipmentId: 'lamp',
    writable: true,
    decode: { kind: 'bit' },
  };
  const merged = mergeExtras({ ...old, points: [...old.points, sw as never] });
  expect(merged.equipment[0].lighting?.switchPointId).toBe('sw');
});

it('伺服器已有色溫，或色溫點位已不存在時，不使用瀏覽器的舊設定', () => {
  storeOld();
  expect(
    mergeExtras(data({ lighting: { colorTemp: stepless } })).equipment[0]
      .lighting?.colorTemp,
  ).toEqual(stepless);
  expect(mergeExtras(data({ lighting: {} }, [])).equipment[0].lighting).toEqual(
    {},
  );
  expect(loadExtras().equipment.lamp).toBeDefined();
});
