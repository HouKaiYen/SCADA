import type { PagePlacement } from './io';

/** 警報跳到：某子系統的某一頁，或警報位置與攝影機畫面 */
export type AlarmTarget =
  | {
      readonly kind: 'page';
      readonly subsystemId: string;
      readonly pageId: string;
    }
  | { readonly kind: 'locate' };

type Targeted = { readonly alarmTarget?: AlarmTarget };

const isValid = (
  target: AlarmTarget | undefined,
  appears: readonly PagePlacement[],
): target is AlarmTarget =>
  !!target &&
  (target.kind === 'locate' ||
    appears.some(
      ({ subsystemId, pageId }) =>
        subsystemId === target.subsystemId && pageId === target.pageId,
    ));

/**
 * 點位警報的目標：點位的設定、設備的設定、設備的所在頁面。
 * appears 為設備目前出現的頁面；設定的頁面不在其中時視為未設定。
 */
export function resolveTarget(
  point: Targeted,
  equipment: Targeted & {
    readonly subsystemId: string;
    readonly floorId: string;
  },
  appears: readonly PagePlacement[],
): AlarmTarget {
  return (
    [point.alarmTarget, equipment.alarmTarget].find((target) =>
      isValid(target, appears),
    ) ?? {
      kind: 'page',
      subsystemId: equipment.subsystemId,
      pageId: equipment.floorId,
    }
  );
}

/** 警報群組的目標：第一張放置該群組的點位總表（boards 依子系統順序）；沒有時不切換。 */
export function groupTarget(
  groupId: string,
  boards: readonly (PagePlacement & { readonly groups: readonly string[] })[],
): AlarmTarget | undefined {
  const board = boards.find(({ groups }) => groups.includes(groupId));
  return (
    board && {
      kind: 'page',
      subsystemId: board.subsystemId,
      pageId: board.pageId,
    }
  );
}

/** 監控畫面的網址；警報位置畫面以點位或設備開啟。 */
export function targetHref(
  target: AlarmTarget,
  source: { readonly pointId?: string; readonly equipmentId?: string },
): string {
  if (target.kind === 'page')
    // 沒有頁面的子系統（能源管理）直接開啟子系統畫面
    return target.pageId
      ? `/monitoring/subsystems/${target.subsystemId}?${new URLSearchParams({ page: target.pageId })}`
      : `/monitoring/subsystems/${target.subsystemId}`;
  const query: Record<string, string> = source.pointId
    ? { point: source.pointId }
    : { equipment: source.equipmentId ?? '' };
  return `/monitoring/alarm-location?${new URLSearchParams(query)}`;
}
