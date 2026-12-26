import { timeValue, type ExportColumn } from '@/features/record-export';
import {
  missingText,
  type RecordedPoint,
  type ValueSample,
} from './value-records';
import type { TrendBucket } from './value-trend';

/** 與畫面相同，最多六位小數；避免換算留下的一長串尾數。 */
const rounded = (value: number | null) =>
  value === null ? null : Number(value.toFixed(6));

const pointColumns = (point: RecordedPoint) => [
  { name: '設備', value: () => point.equipmentName },
  { name: '點位', value: () => point.name },
];

export const valueColumns = (
  point: RecordedPoint,
): readonly ExportColumn<ValueSample>[] => [
  { name: '時間', value: (sample) => timeValue(sample.sampledAt) },
  ...pointColumns(point),
  { name: '數值', value: (sample) => rounded(sample.value) },
  { name: '單位', value: () => point.unit },
  { name: '說明', value: missingText },
];

/** 時間為該時段的起點；沒有資料的時段三個數值留空。 */
export const trendColumns = (
  point: RecordedPoint,
): readonly ExportColumn<TrendBucket>[] => [
  { name: '時間', value: (bucket) => new Date(bucket.time) },
  ...pointColumns(point),
  { name: '最低', value: (bucket) => rounded(bucket.min) },
  { name: '平均', value: (bucket) => rounded(bucket.avg) },
  { name: '最高', value: (bucket) => rounded(bucket.max) },
  { name: '單位', value: () => point.unit },
];
