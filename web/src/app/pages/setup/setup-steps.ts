export type StepKey =
  | 'pages'
  | 'communication'
  | 'points'
  | 'graphics'
  | 'alarms'
  | 'schedules'
  | 'accounts'
  | 'storage';

/**
 * done：已完成；todo：未完成；
 * none：已有設定內容但尚未定義完成條件。
 */
export type StepStatus = 'done' | 'todo' | 'none';

export type SetupStep = {
  readonly key: StepKey;
  readonly number: number;
  readonly title: string;
};

export const setupSteps: readonly SetupStep[] = [
  {
    key: 'pages',
    number: 1,
    title: '子系統及頁面',
  },
  {
    key: 'communication',
    number: 2,
    title: '通訊連線',
  },
  {
    key: 'points',
    number: 3,
    title: '設備與點位',
  },
  {
    key: 'alarms',
    number: 4,
    title: '警報',
  },
  {
    key: 'schedules',
    number: 5,
    title: '排程與連動',
  },
  {
    key: 'graphics',
    number: 6,
    title: '圖控',
  },
  {
    key: 'accounts',
    number: 7,
    title: '帳號與權限',
  },
  {
    key: 'storage',
    number: 8,
    title: '資料儲存',
  },
];

const keys = new Set<string>(setupSteps.map((step) => step.key));

export function isSiteReady({
  floorCount,
  enabledCount,
}: {
  floorCount: number;
  enabledCount: number;
}) {
  return floorCount > 0 && enabledCount > 0;
}

export function stepStatuses({
  siteReady,
}: {
  siteReady: boolean;
}): Record<StepKey, StepStatus> {
  return {
    pages: siteReady ? 'done' : 'todo',
    communication: 'none',
    points: 'none',
    graphics: 'none',
    alarms: 'none',
    schedules: 'none',
    accounts: 'none',
    storage: 'none',
  };
}

/** 第一個未完成的步驟；沒有未完成時為第一個尚未完成的步驟。 */
export function defaultStep(statuses: Record<StepKey, StepStatus>): StepKey {
  const todo = setupSteps.find((step) => statuses[step.key] === 'todo');
  if (todo) return todo.key;
  const open = setupSteps.find((step) => statuses[step.key] !== 'done');
  return open?.key ?? 'pages';
}

/** 在指定步驟之前第一個未完成的步驟。 */
export function blockingStep(
  key: StepKey,
  statuses: Record<StepKey, StepStatus>,
): SetupStep | undefined {
  const index = setupSteps.findIndex((step) => step.key === key);
  return setupSteps
    .slice(0, index)
    .find((step) => statuses[step.key] === 'todo');
}

/** 網址未指定時回傳 undefined；未知步驟回到第一步。 */
export function parseStepKey(value: string | null): StepKey | undefined {
  if (value === null || value === '') return undefined;
  return keys.has(value) ? (value as StepKey) : 'pages';
}
