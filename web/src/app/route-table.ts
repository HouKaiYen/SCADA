import type { RouteObject } from 'react-router';

/**
 * 網址對應的頁面代號（不含畫面）；router.tsx 依代號接上畫面。
 * 既有網址與查詢參數（?step=、?page=、?view=、from=alarm）全部保留。
 */
export const routeTable: RouteObject[] = [
  { id: 'entry', path: '/' },
  { id: 'login', path: '/login' },
  { id: 'change-password', path: '/change-password' },
  {
    id: 'workspace',
    children: [
      { id: 'icons', path: '/icons' },
      {
        path: '/monitoring',
        children: [
          { id: 'monitoring-overview', index: true },
          { id: 'alarm-location', path: 'alarm-location' },
          { id: 'live-alarms', path: 'alarms' },
          { id: 'alarm-history', path: 'alarms/history' },
          { id: 'alarm-event', path: 'alarms/event' },
          { id: 'records', path: 'records' },
          { id: 'reports', path: 'reports' },
          { id: 'communication-status', path: 'communication' },
          { id: 'monitoring-schedules', path: 'schedules' },
          { id: 'schedule-detail', path: 'schedules/lighting' },
          { id: 'reliability-report', path: 'reliability' },
          { id: 'monitoring-subsystem', path: 'subsystems/:subsystemId' },
          { id: 'monitoring-energy-water', path: 'subsystems/energy/water' },
        ],
      },
      {
        path: '/engineering',
        children: [
          { id: 'engineering-setup', index: true },
          { id: 'license', path: 'license' },
          { id: 'system-settings', path: 'system' },
          { id: 'config-versions', path: 'system/versions' },
          { id: 'full-backup', path: 'system/backup' },
          { id: 'legacy-versions', path: 'versions' },
          { id: 'legacy-tariffs', path: 'tariffs' },
          { id: 'device-templates', path: 'device-files' },
          { id: 'legacy-subsystems', path: 'subsystems' },
          { id: 'legacy-schedules', path: 'schedules' },
          { id: 'reliability-editor', path: 'graphics/reliability' },
          { id: 'graphic-editor', path: 'graphics/:subsystemId' },
          { id: 'graphic-editor-energy-water', path: 'graphics/energy/water' },
          { id: 'tariff-rates', path: 'graphics/energy/tariffs' },
        ],
      },
      { id: 'not-found', path: '*' },
    ],
  },
];

/** 只顯示目前頁面內容的監控頁；子系統頁另外判斷 */
const livePaths = new Set([
  '/monitoring',
  '/monitoring/alarms',
  '/monitoring/alarms/event',
  '/monitoring/alarm-location',
  '/monitoring/communication',
]);

/**
 * 工程人員開啟這一頁前是否要載入全部設備、點位與通訊設定。
 * 沒有列為即時監控頁的一律載入：漏列只會多等，不會少功能。
 */
export function needsEngineeringData(path: string) {
  const page = path.replace(/\/$/, '');
  return !livePaths.has(page) && !page.startsWith('/monitoring/subsystems/');
}

/** 不需登入的頁面 */
const publicPaths = new Set(['/', '/login']);

/** 路由權限判斷所需的身分資訊（來自伺服器的權限查詢）。 */
export type RouteSession = {
  readonly canEngineer: boolean;
  readonly viewOnly?: boolean;
  readonly visitor?: boolean;
  readonly viewableSubsystems?: readonly string[] | null;
};

/** 訪客可開的監控頁面；子系統頁另依開放清單判斷。 */
const visitorPaths = new Set([
  '/monitoring',
  '/monitoring/alarms',
  '/monitoring/alarms/history',
  '/monitoring/alarms/event',
  '/monitoring/alarm-location',
  '/monitoring/records',
  '/monitoring/schedules',
  '/monitoring/schedules/lighting',
  '/icons',
]);

/**
 * 監控選單與總覽是否列出這個連結：訪客只列出可開的頁面，與路由權限用同一份清單。
 * 子系統與可靠度分析另依開放清單判斷。
 */
export const linkShown = (
  session: Pick<RouteSession, 'visitor'> | null | undefined,
  path: string,
) => !session?.visitor || visitorPaths.has(path);

function visitorMayOpen(path: string, session: RouteSession) {
  const subsystem = /^\/monitoring\/subsystems\/([^/]+)/.exec(path)?.[1];
  return subsystem
    ? !!session.viewableSubsystems?.includes(subsystem)
    : visitorPaths.has(path);
}

/**
 * 依伺服器回傳的身分決定能否進入：allow 進入、public 顯示公開版（未登入的圖例頁）、
 * login 導向登入頁、forbidden 顯示無權限、relogin 要求重新登入（僅供查看時進入工程區）。
 * openedPath 是登入到期當下已開著的頁面，保留顯示，不打斷正在看的內容。
 */
export function routeAccess(
  url: string,
  session: RouteSession | null,
  openedPath: string | null = null,
): 'allow' | 'public' | 'login' | 'forbidden' | 'relogin' {
  const path = url.split(/[?#]/)[0].replace(/\/$/, '') || '/';
  if (publicPaths.has(path)) return 'allow';
  if (session?.visitor)
    return visitorMayOpen(path, session) ? 'allow' : 'login';
  if (path === '/icons') return session ? 'allow' : 'public';
  if (!session) return 'login';
  const engineering =
    path === '/engineering' || path.startsWith('/engineering/');
  if (!engineering) return 'allow';
  if (!session.canEngineer) return 'forbidden';
  return session.viewOnly && openedPath !== path ? 'relogin' : 'allow';
}

/** 登入後返回的網址：只接受站內路徑（避免被導向其他網站），登入頁本身不算。 */
export function redirectTarget(value: string | null, fallback: string) {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    // 反斜線與控制字元會被瀏覽器改成斜線或略過，可能變成其他網站
    // eslint-disable-next-line no-control-regex
    /[\\\u0000-\u001f]/.test(value)
  )
    return fallback;
  const path = value.split(/[?#]/)[0];
  return path === '/login' ? fallback : value;
}
