import { expect, it } from 'vitest';
import type { FloorDevice, FloorPoint } from '@/shared/floor-plan';
import { pointMarker } from './point-marker';

const tile = (id: string, label: string): FloorPoint => ({
  id,
  code: id,
  label,
  value: '',
  level: 'normal',
  kind: 'fault',
});
const pump: FloorDevice = {
  id: 'fp-01',
  label: '消防泵浦 FP-01',
  kind: 'pump',
  x: 50,
  y: 50,
  primaryPointId: 'run',
  iconSource: 'device',
  points: [tile('run', '運轉'), tile('fault', '故障')],
};

it('單點標記只含該點位，圖示取自點位，不與設備標記共用位置', () => {
  const marker = pointMarker(pump, 'fault');
  expect(marker).toMatchObject({
    id: 'point:fault',
    label: '消防泵浦 FP-01 故障',
    iconSource: 'point',
    primaryPointId: undefined,
    controls: undefined,
  });
  expect(marker?.points.map(({ id }) => id)).toEqual(['fault']);
});

it('點位不在卡片上（例如可控制點位）時不建立標記', () => {
  expect(pointMarker(pump, 'command')).toBeUndefined();
});

it('單點標記不計入設備其他離線的可控制點位', () => {
  expect(
    pointMarker({ ...pump, offlineControls: 2 }, 'fault')?.offlineControls,
  ).toBeUndefined();
});
