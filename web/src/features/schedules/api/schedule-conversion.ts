/**
 * 預覽格式（時間列的 `values[]`、`arming`）與 API 格式（`targets[].kind`、`entries[].actions`）互轉。
 * 數位、代碼與數值為 set，按鈕為 pulse，警報開關的 1／0 為 arm／disarm，null 不產生動作。
 */
import {
  buttonIdOf,
  buttonTargetId,
  groupIdOf,
  groupTargetId,
} from '@/features/virtual-buttons';
import type { ScheduleDefinition, ScheduleTarget } from '../model/schedule';

export type ApiTarget = {
  readonly pointId: string;
  readonly kind: 'control' | 'arming' | 'button' | 'group';
};

/** 控制目錄以前綴區分虛擬按鍵與控制群組，伺服器的排程以 kind 區分。 */
export const targetIdOf = (kind: string, id: string) =>
  kind === 'button'
    ? buttonTargetId(id)
    : kind === 'group'
      ? groupTargetId(id)
      : id;

function toApiTarget({ pointId, arming }: ScheduleTarget): ApiTarget {
  const button = buttonIdOf(pointId);
  if (button) return { pointId: button, kind: 'button' };
  const group = groupIdOf(pointId);
  if (group) return { pointId: group, kind: 'group' };
  return { pointId, kind: arming ? 'arming' : 'control' };
}

export type ApiAction = {
  readonly target: number;
  readonly op: 'set' | 'pulse' | 'arm' | 'disarm';
  readonly value?: number | null;
};

export type ApiEntry = {
  readonly time: string;
  readonly nextDay?: boolean;
  readonly actions: readonly ApiAction[];
};

export type ApiDefinition = {
  readonly name?: string | null;
  readonly mode: 'weekly' | 'once';
  readonly days?: readonly number[] | null;
  readonly date?: string | null;
  readonly targets: readonly ApiTarget[];
  readonly entries: readonly ApiEntry[];
  readonly holidays?: readonly string[] | null;
};

function valueOf(action: ApiAction | undefined) {
  if (!action) return null;
  if (action.op === 'arm' || action.op === 'pulse') return 1;
  if (action.op === 'disarm') return 0;
  return action.value ?? null;
}

function actionOf(
  target: ScheduleTarget,
  index: number,
  value: number,
): ApiAction {
  if (target.arming) return { target: index, op: value ? 'arm' : 'disarm' };
  if (target.pulse) return { target: index, op: 'pulse' };
  return { target: index, op: 'set', value };
}

export function fromApiDefinition(api: ApiDefinition): ScheduleDefinition {
  return {
    mode: api.mode,
    days: api.days ?? [],
    ...(api.date && { date: api.date }),
    targets: api.targets.map(({ pointId, kind }, index) => ({
      pointId: targetIdOf(kind, pointId),
      arming: kind === 'arming',
      ...(api.entries.some(({ actions }) =>
        actions.some(({ target, op }) => target === index && op === 'pulse'),
      ) && { pulse: true }),
    })),
    entries: api.entries.map(({ time, nextDay, actions }) => ({
      // 舊格式轉換的時間可能帶秒，畫面與儲存都只到分
      time: time.slice(0, 5),
      ...(nextDay && { nextDay: true }),
      values: api.targets.map((_, index) =>
        valueOf(actions.find(({ target }) => target === index)),
      ),
    })),
    holidays: api.holidays ?? [],
  };
}

export function toApiDefinition(
  name: string,
  definition: ScheduleDefinition,
): ApiDefinition {
  const weekly = definition.mode === 'weekly';
  return {
    name,
    mode: definition.mode,
    ...(weekly
      ? { days: [...definition.days].sort() }
      : { date: definition.date }),
    targets: definition.targets.map(toApiTarget),
    entries: definition.entries.map(({ time, nextDay, values }) => ({
      time,
      nextDay: nextDay ?? false,
      actions: definition.targets.flatMap((target, index) => {
        const value = values[index] ?? null;
        return value === null ? [] : [actionOf(target, index, value)];
      }),
    })),
    holidays: definition.holidays,
  };
}
