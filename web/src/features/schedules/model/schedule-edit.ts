/** 排程草稿的編輯操作：每個函式回傳新的定義。 */
import { type ControlTargetCatalog } from '@/features/control-targets';
import type {
  ScheduleDefinition,
  ScheduleEntry,
  ScheduleTarget,
} from './schedule';

const targetOf = (
  catalog: ControlTargetCatalog,
  pointId: string,
  arming: boolean,
): ScheduleTarget => ({
  pointId,
  arming,
  ...(!arming && catalog.point(pointId)?.pulse && { pulse: true }),
});

/** 加入控制對象選單的值 */
export const targetKey = (pointId: string, arming: boolean) =>
  JSON.stringify([pointId, arming]);

/** 尚未加入、可作為控制對象的點位與警報開關 */
export const targetOptions = (
  catalog: ControlTargetCatalog,
  draft: ScheduleDefinition,
) =>
  catalog.points
    .flatMap((point) => [
      ...(point.writable
        ? [{ key: targetKey(point.id, false), label: point.label }]
        : []),
      ...(point.arming
        ? [{ key: targetKey(point.id, true), label: `${point.label} 警報開關` }]
        : []),
    ])
    .filter(
      ({ key }) =>
        !draft.targets.some(
          (target) => targetKey(target.pointId, target.arming) === key,
        ),
    );

export const addTarget = (
  catalog: ControlTargetCatalog,
  draft: ScheduleDefinition,
  key: string,
): ScheduleDefinition => {
  const [pointId, arming] = JSON.parse(key) as [string, boolean];
  return {
    ...draft,
    targets: [...draft.targets, targetOf(catalog, pointId, arming)],
    entries: draft.entries.map((entry) => ({
      ...entry,
      values: [...entry.values, null],
    })),
  };
};

export const removeTarget = (
  draft: ScheduleDefinition,
  index: number,
): ScheduleDefinition => ({
  ...draft,
  targets: draft.targets.filter((_, i) => i !== index),
  entries: draft.entries.map((entry) => ({
    ...entry,
    values: entry.values.filter((_, i) => i !== index),
  })),
});

export const addEntry = (draft: ScheduleDefinition): ScheduleDefinition => ({
  ...draft,
  entries: [
    ...draft.entries,
    { time: '', values: draft.targets.map(() => null) },
  ],
});

/** 取代時間列；未給新內容則移除。 */
export const setEntry = (
  draft: ScheduleDefinition,
  index: number,
  next: ScheduleEntry | undefined,
): ScheduleDefinition => ({
  ...draft,
  entries: next
    ? draft.entries.map((entry, i) => (i === index ? next : entry))
    : draft.entries.filter((_, i) => i !== index),
});

/** 改動作時依目前的控制設定決定是否為按鈕送出 */
export const setValue = (
  catalog: ControlTargetCatalog,
  draft: ScheduleDefinition,
  row: number,
  column: number,
  next: number | null,
): ScheduleDefinition => {
  const { pointId, arming } = draft.targets[column];
  return {
    ...draft,
    targets: catalog.point(pointId)
      ? draft.targets.map((target, i) =>
          i === column ? targetOf(catalog, pointId, arming) : target,
        )
      : draft.targets,
    entries: draft.entries.map((entry, index) =>
      index === row
        ? {
            ...entry,
            values: draft.targets.map((_, i) =>
              i === column ? next : (entry.values[i] ?? null),
            ),
          }
        : entry,
    ),
  };
};
