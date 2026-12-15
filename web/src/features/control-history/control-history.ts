import {
  quicklyOverridden,
  resolveCommands,
  type CommandSource,
  type ControlCommand,
  type ResolvedCommand,
} from '@/features/automation/conflict';
import { nextRun, type Occurrence } from '@/features/schedules/schedule';
import {
  loadSchedules,
  type Schedule,
} from '@/features/schedules/schedule-store';

/** 一筆控制紀錄 */
export type ControlEntry = {
  /** ISO 時間 */
  readonly time: string;
  readonly source: CommandSource;
  /** 操作人、排程或規則名稱 */
  readonly actor: string;
  /** 連動的成立時或解除時 */
  readonly note?: string;
  readonly value: number;
  readonly result: '成功' | '失敗' | '逾時';
  readonly reason?: string;
};

export const targetKey = (pointId: string, arming: boolean) =>
  `${pointId}|${arming ? 'arm' : 'ctl'}`;

const today = (time: string, daysAgo = 0) => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const [h, m, s = 0] = time.split(':').map(Number);
  date.setHours(h, m, s, 0);
  return date.toISOString();
};

/** 預覽的示範紀錄；正式版由伺服器提供（`/targets/{pointId}/history`）。 */
export function demoHistory(): Record<string, readonly ControlEntry[]> {
  return {
    [targetKey('io-b1a-coil-16-啟停', false)]: [
      {
        time: today('08:00', 1),
        source: 'schedule',
        actor: '辦公區空調',
        value: 1,
        result: '成功',
      },
      {
        time: today('18:00', 1),
        source: 'schedule',
        actor: '辦公區空調',
        value: 0,
        result: '成功',
      },
      {
        time: today('09:00:00'),
        source: 'manual',
        actor: '王小明',
        value: 1,
        result: '成功',
      },
      {
        time: today('09:00:20'),
        source: 'rule',
        actor: '火警停空調',
        note: '成立時',
        value: 0,
        result: '成功',
      },
    ],
    [targetKey('io-3f-coil-16-迴路 1 開關', false)]: [
      {
        time: today('18:00', 1),
        source: 'schedule',
        actor: '公共區照明',
        value: 1,
        result: '逾時',
        reason: '設備回饋逾時',
      },
      {
        time: today('23:00', 1),
        source: 'schedule',
        actor: '公共區照明',
        value: 0,
        result: '成功',
      },
      {
        time: today('07:40'),
        source: 'rule',
        actor: '下班有人開走廊燈',
        note: '成立時',
        value: 1,
        result: '成功',
      },
      {
        time: today('07:46'),
        source: 'rule',
        actor: '下班有人開走廊燈',
        note: '解除時',
        value: 0,
        result: '成功',
      },
    ],
    [targetKey('io-1f-discreteInput-0-紅外線 A', true)]: [
      {
        time: today('18:00', 1),
        source: 'schedule',
        actor: '保全區上下班',
        value: 1,
        result: '成功',
      },
      {
        time: today('08:00'),
        source: 'schedule',
        actor: '保全區上下班',
        value: 0,
        result: '成功',
      },
    ],
  };
}

export type ControlSummaryData = {
  /** 依時間由新到舊，最多 20 筆，含被誰覆蓋 */
  readonly recent: readonly ResolvedCommand[];
  readonly last?: ResolvedCommand;
  /** 最後一次手動在 60 秒內被自動控制改掉 */
  readonly overriddenManual?: ResolvedCommand;
  readonly next?: {
    readonly schedule: string;
    readonly run: Occurrence;
    readonly value: number;
  };
};

const toCommand = (entry: ControlEntry, index: number): ControlCommand => ({
  id: `${entry.time}-${index}`,
  at: new Date(entry.time).getTime(),
  order: index,
  source: entry.source,
  actor: entry.actor,
  value: entry.value,
  note: entry.note,
});

/** 已發布且啟用的排程中，對此對象有動作的下一次執行。 */
export function nextScheduled(
  schedules: readonly Schedule[],
  pointId: string,
  arming: boolean,
  now: Date,
): ControlSummaryData['next'] {
  let best: ControlSummaryData['next'];
  for (const schedule of schedules) {
    const definition = schedule.published;
    if (!definition || !schedule.enabled) continue;
    const column = definition.targets.findIndex(
      (target) => target.pointId === pointId && target.arming === arming,
    );
    if (column < 0) continue;
    // 只看此對象有動作的時間列
    const mine = {
      ...definition,
      entries: definition.entries.filter(
        ({ values }) => (values[column] ?? null) !== null,
      ),
    };
    const run = nextRun(mine, now);
    if (run && (!best || run.at < best.run.at))
      best = { schedule: schedule.name, run, value: run.entry.values[column]! };
  }
  return best;
}

export function summarize(
  entries: readonly ControlEntry[],
  next?: ControlSummaryData['next'],
): ControlSummaryData {
  const resolved = resolveCommands(entries.map(toCommand));
  const recent = [...resolved].reverse().slice(0, 20);
  const last = recent[0];
  const overriddenManual = recent.find((command) =>
    quicklyOverridden(command, 60),
  );
  return { recent, last, overriddenManual, next };
}

export function loadSummary(
  pointId: string,
  arming: boolean,
  now = new Date(),
) {
  return summarize(
    demoHistory()[targetKey(pointId, arming)] ?? [],
    nextScheduled(loadSchedules(), pointId, arming, now),
  );
}
