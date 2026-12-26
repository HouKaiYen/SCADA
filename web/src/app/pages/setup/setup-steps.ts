export type StepKey =
  | 'pages'
  | 'communication'
  | 'points'
  | 'graphics'
  | 'alarms'
  | 'schedules'
  | 'accounts'
  | 'storage'
  | 'backup';

/**
 * done：已完成；todo：未完成；
 * none：已有設定內容但尚未定義完成條件；pending：建置中（尚無內容）。
 */
export type StepStatus = 'done' | 'todo' | 'none' | 'pending';

export type SetupStep = {
  readonly key: StepKey;
  readonly number: number;
  readonly title: string;
  /** 此步驟要設定的項目 */
  readonly items: readonly string[];
};

export const setupSteps: readonly SetupStep[] = [
  {
    key: 'pages',
    number: 1,
    title: '子系統及頁面',
    items: [
      '建立案場頁面（頁面、棟別或系統圖）',
      '上傳各頁面的平面圖',
      '啟用子系統並配置使用的頁面',
    ],
  },
  {
    key: 'communication',
    number: 2,
    title: '通訊連線',
    items: [
      'Modbus TCP（閘道或 TCP 設備）',
      'Modbus RTU 匯流排',
      '通訊模組與 Unit ID',
      '模組的通訊位址（依規格產生、範圍、匯入）',
      'BACnet/IP 設備與物件',
    ],
  },
  {
    key: 'points',
    number: 3,
    title: '設備與點位',
    items: [
      '通訊位址分配給設備與點位',
      '狀態文字與單位',
      '警報條件、文字與等級',
    ],
  },
  {
    key: 'alarms',
    number: 4,
    title: '警報',
    items: ['發生時的反應', '警報群組', '全案場警報總表'],
  },
  {
    key: 'schedules',
    number: 5,
    title: '排程與連動',
    items: ['設備排程', '設備連動規則'],
  },
  {
    key: 'graphics',
    number: 6,
    title: '圖控',
    items: ['在平面圖擺放設備標記', '照明範圍、攝影機、點位總表與卡片'],
  },
  {
    key: 'accounts',
    number: 7,
    title: '帳號與權限',
    items: ['使用者帳號', '角色與子系統、圖控權限'],
  },
  {
    key: 'storage',
    number: 8,
    title: '資料儲存',
    items: ['歷史讀值保存多久', '水電表多久存一次'],
  },
  {
    key: 'backup',
    number: 9,
    title: '完整備份',
    items: ['設定連同帳號、權限與歷史紀錄一起備份', '主機故障時整份還原'],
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
    backup: 'pending',
  };
}

/** 第一個未完成的步驟；沒有未完成時為第一個尚未完成（可設定或建置中）的步驟。 */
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
