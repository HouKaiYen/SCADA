/**
 * 排程時間表：每週（星期 × 時間列）或單次，每個時間列為各控制對象指定動作（寫入值），可設假日例外。
 */

/** 控制對象：可控制點位，或點位的警報開關 */
export type ScheduleTarget = {
  readonly pointId: string;
  readonly arming: boolean;
  /** 按鈕式點位：值 1 代表「送出」（API 的 pulse） */
  readonly pulse?: boolean;
};

/** 一個時間列：時間與各對象的寫入值（順序對應 targets；null 為不動作） */
export type ScheduleEntry = {
  readonly time: string;
  /** 隔天：在所屬那天的下一天執行（例如 18:00 開燈、隔天 05:00 關燈） */
  readonly nextDay?: boolean;
  readonly values: readonly (number | null)[];
};

export type ScheduleDefinition = {
  readonly mode: 'weekly' | 'once';
  /** 每週：0＝週日 … 6＝週六 */
  readonly days: readonly number[];
  /** 單次：YYYY-MM-DD */
  readonly date?: string;
  readonly targets: readonly ScheduleTarget[];
  readonly entries: readonly ScheduleEntry[];
  /** 假日例外日期 YYYY-MM-DD */
  readonly holidays: readonly string[];
};

/** 升級前的排程：首次時間＋每週重複或單次，每個對象一個寫入值 */
export type LegacyDefinition = {
  readonly firstAt: string;
  readonly weekly: boolean;
  readonly targets: readonly { pointId: string; value: number }[];
};

export type Occurrence = {
  readonly at: Date;
  readonly entry: ScheduleEntry;
  /** 不執行的原因 */
  readonly skipped?: '假日例外';
};

const pad = (value: number) => String(value).padStart(2, '0');

export const dateKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const atTime = (day: Date, time: string) => {
  const [h, m] = time.split(':').map(Number);
  const at = new Date(day);
  at.setHours(h, m, 0, 0);
  return at;
};

/** [from, to) 期間的執行時間點，依時間排序；假日例外的時間點標示略過。 */
export function occurrences(
  definition: ScheduleDefinition,
  from: Date,
  to: Date,
): Occurrence[] {
  const result: Occurrence[] = [];
  // 從前一天開始，才找得到前一天的「隔天」時間列
  const day = new Date(from);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - 1);
  for (; day < to; day.setDate(day.getDate() + 1)) {
    // 所屬的那天：星期、單次日期與假日例外都依這天判斷
    const key = dateKey(day);
    const runs =
      definition.mode === 'weekly'
        ? definition.days.includes(day.getDay())
        : definition.date === key;
    if (!runs) continue;
    for (const entry of definition.entries) {
      // 編輯中還沒填時間的時間列
      if (!entry.time) continue;
      const runDay = new Date(day);
      if (entry.nextDay) runDay.setDate(runDay.getDate() + 1);
      const at = atTime(runDay, entry.time);
      if (at < from || at >= to) continue;
      result.push(
        definition.holidays.includes(key)
          ? { at, entry, skipped: '假日例外' }
          : { at, entry },
      );
    }
  }
  return result.sort((x, y) => x.at.getTime() - y.at.getTime());
}

const day = 24 * 60 * 60 * 1000;

/** 未來 7 天的預覽（含假日例外略過的時間點）。 */
export const preview = (definition: ScheduleDefinition, now: Date) =>
  occurrences(definition, now, new Date(now.getTime() + 7 * day));

/** 下一次會執行的時間點；一年內都沒有時為 undefined。 */
export const nextRun = (definition: ScheduleDefinition, now: Date) =>
  occurrences(definition, now, new Date(now.getTime() + 366 * day)).find(
    ({ skipped }) => !skipped,
  );

export type ScheduleProblem = {
  readonly text: string;
  /** 有問題的時間列 */
  readonly entry?: number;
};

/** 發布前檢查。 */
export function validate(
  definition: ScheduleDefinition,
  now: Date,
  targetExists: (target: ScheduleTarget) => boolean = () => true,
  /** 問題訊息中的對象名稱 */
  targetName: (target: ScheduleTarget, index: number) => string = (_, index) =>
    `第 ${index + 1} 個控制對象`,
): ScheduleProblem[] {
  const problems: ScheduleProblem[] = [];
  if (definition.targets.length === 0)
    problems.push({ text: '至少要有一個控制對象' });
  definition.targets.forEach((target, index) => {
    if (!targetExists(target))
      problems.push({
        text: `${targetName(target, index)} 已不可控制或已刪除，請移除或改選`,
      });
  });
  if (definition.entries.length === 0)
    problems.push({ text: '至少要有一個時間列' });
  if (definition.mode === 'weekly' && definition.days.length === 0)
    problems.push({ text: '未勾選星期' });
  if (definition.mode === 'once') {
    if (!definition.date) problems.push({ text: '未選擇日期' });
    else if (!nextRun(definition, now))
      problems.push({ text: '單次排程的時間已過' });
  }
  const seen = new Map<string, number>();
  definition.entries.forEach((entry, index) => {
    if (!entry.time) problems.push({ text: '時間未填寫', entry: index });
    else if (seen.has(`${entry.time}|${entry.nextDay ?? false}`))
      problems.push({
        text: `${entry.nextDay ? '隔天 ' : ''}${entry.time} 重複`,
        entry: index,
      });
    else seen.set(`${entry.time}|${entry.nextDay ?? false}`, index);
    if (entry.values.every((value) => value === null))
      problems.push({
        text: `${entry.time || '時間列'} 沒有任何動作`,
        entry: index,
      });
  });
  return problems;
}

/** 升級前的排程轉為新格式：首次時間的星期與時間（單次則為日期與時間）。 */
export function fromLegacy(legacy: LegacyDefinition): ScheduleDefinition {
  const first = new Date(legacy.firstAt);
  const entry: ScheduleEntry = {
    time: `${pad(first.getHours())}:${pad(first.getMinutes())}`,
    values: legacy.targets.map(({ value }) => value),
  };
  return {
    mode: legacy.weekly ? 'weekly' : 'once',
    days: legacy.weekly ? [first.getDay()] : [],
    date: legacy.weekly ? undefined : dateKey(first),
    targets: legacy.targets.map(({ pointId }) => ({ pointId, arming: false })),
    entries: [entry],
    holidays: [],
  };
}

/** 操作人員只能改時間表：比對控制對象與各列動作是否不變。 */
export function onlyTimesChanged(
  before: ScheduleDefinition,
  after: ScheduleDefinition,
): boolean {
  const actions = (definition: ScheduleDefinition) =>
    JSON.stringify({
      targets: definition.targets,
      values: definition.entries.map(({ values }) => values),
    });
  return actions(before) === actions(after);
}
