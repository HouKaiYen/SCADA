import { timeValue, type ExportColumn } from '@/features/record-export';
import type { AlarmDetail } from '../api/alarm-source';
import { statusText } from './alarm-status';

/** 警報歷史的匯出欄位；觸發值保留數字，單位取自點位設定。 */
export const alarmColumns = (
  unitOf: (pointId: string) => string | undefined,
): readonly ExportColumn<AlarmDetail>[] => [
  { name: '發生時間', value: (alarm) => timeValue(alarm.raisedAt) },
  { name: '等級', value: (alarm) => alarm.level ?? '未分級' },
  { name: '警報', value: (alarm) => alarm.title },
  { name: '子系統', value: (alarm) => alarm.subsystemName },
  { name: '頁面', value: (alarm) => alarm.pageName },
  { name: '設備', value: (alarm) => alarm.equipmentName },
  { name: '點位', value: (alarm) => alarm.pointName },
  { name: '觸發狀態', value: (alarm) => alarm.stateText },
  { name: '觸發值', value: (alarm) => alarm.triggerValue },
  {
    name: '單位',
    value: (alarm) =>
      alarm.triggerValue === undefined || !alarm.pointId
        ? undefined
        : unitOf(alarm.pointId),
  },
  { name: '狀態', value: statusText },
  { name: '復歸時間', value: (alarm) => timeValue(alarm.recoveredAt) },
  { name: '確認時間', value: (alarm) => timeValue(alarm.acknowledgedAt) },
  { name: '確認人', value: (alarm) => alarm.acknowledgedBy },
  { name: '連動規則', value: (alarm) => alarm.rule },
];
