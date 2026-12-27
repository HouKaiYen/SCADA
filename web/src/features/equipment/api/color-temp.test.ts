import { expect, it } from 'vitest';
import { lightingFromBody, lightingToBody } from './lighting-mapping';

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
