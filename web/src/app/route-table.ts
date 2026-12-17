import type { RouteObject } from 'react-router';
import { isPreviewRole } from '@/features/auth';

/**
 * 網址對應的頁面代號（不含畫面）；router.tsx 依代號接上畫面。
 * 既有網址與查詢參數（?step=、?page=、?view=、from=alarm）全部保留。
 */
export const routeTable: RouteObject[] = [
  { id: 'entry', path: '/' },
  { id: 'property', path: '/property' },
  { id: 'login', path: '/login' },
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
          { id: 'operation-log', path: 'operation-log' },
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
          { id: 'device-templates', path: 'device-files' },
          { id: 'legacy-subsystems', path: 'subsystems' },
          { id: 'legacy-schedules', path: 'schedules' },
          { id: 'reliability-editor', path: 'graphics/reliability' },
          { id: 'graphic-editor', path: 'graphics/:subsystemId' },
          { id: 'graphic-editor-energy-water', path: 'graphics/energy/water' },
        ],
      },
      { id: 'not-found', path: '*' },
    ],
  },
];

/** 不需登入的頁面 */
const publicPaths = new Set(['/', '/login', '/property']);

/**
 * 依示範角色決定能否進入：allow 進入、public 顯示公開版（未登入的圖例頁）、
 * login 導向登入頁、forbidden 顯示無權限。正式登入（任務 2.1）後改由能力查詢決定。
 */
export function routeAccess(
  url: string,
  role: string | null,
): 'allow' | 'public' | 'login' | 'forbidden' {
  const path = url.split(/[?#]/)[0].replace(/\/$/, '') || '/';
  if (publicPaths.has(path)) return 'allow';
  const signedIn = isPreviewRole(role);
  if (path === '/icons') return signedIn ? 'allow' : 'public';
  if (!signedIn) return 'login';
  const engineering =
    path === '/engineering' || path.startsWith('/engineering/');
  return engineering && role !== 'engineer' ? 'forbidden' : 'allow';
}
