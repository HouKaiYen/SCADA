import type { ReactNode } from 'react';
import {
  Link,
  Navigate,
  useParams,
  useSearchParams,
  type RouteObject,
} from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  canViewReliability,
  canViewSubsystem,
  sessionQuery,
} from '@/features/auth';
import { isConfigured, subsystems } from '@/features/subsystems';
import { lazyPage } from './lazy-page';
import { routeTable } from './route-table';
import { SystemSettingsTabs } from './SystemSettingsTabs';
import type { PageHandle } from './page-title';

// 每一頁開啟時才下載自己的程式，登入頁不必先載入工程區、圖表與連動畫布。
// 一律下載 pages/ 的模組：直接下載功能的 index.ts 會把該功能沒用到的頁面也併進入口。
const Overview = lazyPage(async () => (await import('./Overview')).Overview);
const LiveAlarms = lazyPage(
  async () => (await import('./pages/live-alarms')).LiveAlarms,
);
const AlarmHistory = lazyPage(
  async () => (await import('./pages/alarm-history')).AlarmHistory,
);
const AlarmLocation = lazyPage(
  async () => (await import('./pages/AlarmLocation')).AlarmLocation,
);
const CommunicationStatusPage = lazyPage(
  async () =>
    (await import('./pages/communication-status')).CommunicationStatusPage,
);
const DeviceFileEditor = lazyPage(
  async () => (await import('./pages/device-files')).DeviceFileEditor,
);
const ElevatorMonitorPage = lazyPage(
  async () => (await import('./pages/ElevatorPages')).ElevatorMonitorPage,
);
const ElevatorEditorPage = lazyPage(
  async () => (await import('./pages/ElevatorPages')).ElevatorEditorPage,
);
const EnergyMonitor = lazyPage(
  async () => (await import('./pages/energy-monitor')).EnergyMonitor,
);
const EnergyEditor = lazyPage(
  async () => (await import('./pages/energy-editor')).EnergyEditor,
);
const TariffRatesPage = lazyPage(
  async () => (await import('./pages/energy-editor')).TariffRatesPage,
);
const ConfigVersionsPage = lazyPage(
  async () => (await import('./pages/config-versions')).ConfigVersionsPage,
);
const SystemSettings = lazyPage(
  async () => (await import('./pages/system-settings')).SystemSettings,
);
const FullBackupPage = lazyPage(
  async () => (await import('./pages/system-settings')).FullBackupPage,
);
const RecordsPage = lazyPage(
  async () => (await import('./pages/records')).RecordsPage,
);
const ReportsPage = lazyPage(
  async () => (await import('./pages/reports')).ReportsPage,
);
const ReliabilityReport = lazyPage(
  async () => (await import('./pages/reliability')).ReliabilityReport,
);
const ReliabilityEditor = lazyPage(
  async () => (await import('./pages/reliability')).ReliabilityEditor,
);
const EquipmentIconGallery = lazyPage(
  async () =>
    (await import('./pages/gallery/EquipmentIconGallery')).EquipmentIconGallery,
);
const GraphicPage = lazyPage(
  async () => (await import('./pages/graphics/GraphicPages')).GraphicPage,
);
const ScheduleAutomationTabs = lazyPage(
  async () =>
    (await import('./pages/ScheduleAutomationTabs')).ScheduleAutomationTabs,
);
const EngineeringSetup = lazyPage(
  async () => (await import('./pages/setup/EngineeringSetup')).EngineeringSetup,
);

const notFoundTitle = '找不到頁面';
const subsystemOf = (id: string | undefined) =>
  subsystems.find((item) => item.id === id);
const monitoredTitle = ({
  subsystemId,
}: Readonly<Record<string, string | undefined>>) => {
  const item = subsystemOf(subsystemId);
  return item && isConfigured(item.id) ? item.name : notFoundTitle;
};
const editedTitle = ({
  subsystemId,
}: Readonly<Record<string, string | undefined>>) =>
  subsystemOf(subsystemId)?.name ?? notFoundTitle;

function NotFound() {
  return <Link to="/monitoring">返回監控總覽</Link>;
}

function BackToGraphics({ children }: { children: ReactNode }) {
  return (
    <>
      <p>
        <Link to="/engineering?step=graphics">← 返回建置流程：圖控</Link>
      </p>
      {children}
    </>
  );
}

const systemSettingsTab = (title: string, page: ReactNode) => ({
  title,
  element: <SystemSettingsTabs>{page}</SystemSettingsTabs>,
});

/** 子系統或網址指定的頁面（?page=）改變時重新開啟圖控，例如警報跳轉到同一子系統的另一頁 */
function usePageKey() {
  const [search] = useSearchParams();
  return (subsystemId: string) => `${subsystemId}:${search.get('page') ?? ''}`;
}

/** 監控區子系統頁：能源管理分電表（預設）與水表，電梯為卡片頁，其他為平面圖。 */
function MonitoringSubsystem({ water = false }: { water?: boolean }) {
  const { subsystemId = 'energy' } = useParams();
  const pageKey = usePageKey();
  const { data: session } = useQuery(sessionQuery);
  const item = subsystemOf(subsystemId);
  if (session && !canViewSubsystem(session, subsystemId)) return <NotFound />;
  if (!item || !isConfigured(item.id) || (water && item.id !== 'energy'))
    return <NotFound />;
  if (item.id === 'energy')
    return <EnergyMonitor kind={water ? 'water' : 'electric'} />;
  if (item.id === 'elevator') return <ElevatorMonitorPage />;
  return (
    <GraphicPage key={pageKey(item.id)} subsystem={item} editing={false} />
  );
}

/** 可靠度分析不屬於子系統授權，僅限工程人員。 */
function ReliabilityGuard() {
  const { data: session } = useQuery(sessionQuery);
  return session && !canViewReliability(session) ? (
    <NotFound />
  ) : (
    <ReliabilityReport />
  );
}

/** 工程區子系統圖控編輯。 */
function GraphicEditor({ water = false }: { water?: boolean }) {
  const { subsystemId = 'energy' } = useParams();
  const pageKey = usePageKey();
  const item = subsystemOf(subsystemId);
  if (!item || (water && item.id !== 'energy')) return <NotFound />;
  return (
    <BackToGraphics>
      {item.id === 'energy' ? (
        <EnergyEditor kind={water ? 'water' : 'electric'} />
      ) : item.id === 'elevator' ? (
        <ElevatorEditorPage />
      ) : (
        <GraphicPage key={pageKey(item.id)} subsystem={item} editing />
      )}
    </BackToGraphics>
  );
}

const pages: Record<
  string,
  { title: PageHandle['title']; element: ReactNode }
> = {
  icons: { title: '設備與狀態圖例', element: <EquipmentIconGallery /> },
  'monitoring-overview': { title: '案場總覽', element: <Overview /> },
  'alarm-location': {
    title: '警報位置與攝影機',
    element: <AlarmLocation />,
  },
  'live-alarms': { title: '即時警報', element: <LiveAlarms view="live" /> },
  'alarm-history': { title: '警報歷史', element: <AlarmHistory /> },
  'alarm-event': { title: '警報詳情', element: <LiveAlarms view="event" /> },
  records: { title: '紀錄', element: <RecordsPage /> },
  reports: { title: '報表', element: <ReportsPage /> },
  'communication-status': {
    title: '通訊狀態',
    element: <CommunicationStatusPage />,
  },
  'monitoring-schedules': {
    title: '排程與連動',
    element: <ScheduleAutomationTabs editing={false} />,
  },
  // 原示範排程的詳情網址：改看排程清單
  'schedule-detail': {
    title: '排程與連動',
    element: <Navigate to="/monitoring/schedules" replace />,
  },
  'reliability-report': {
    title: '可靠度分析',
    element: <ReliabilityGuard />,
  },
  'monitoring-subsystem': {
    title: monitoredTitle,
    element: <MonitoringSubsystem />,
  },
  'monitoring-energy-water': {
    title: () => monitoredTitle({ subsystemId: 'energy' }),
    element: <MonitoringSubsystem water />,
  },
  'engineering-setup': { title: '工程建置流程', element: <EngineeringSetup /> },
  // 軟體授權原本獨立一頁，已併入系統設定
  license: {
    title: '系統設定',
    element: <Navigate to="/engineering/system" replace />,
  },
  'system-settings': systemSettingsTab('系統設定', <SystemSettings />),
  'config-versions': systemSettingsTab(
    '專案存檔與還原',
    <ConfigVersionsPage />,
  ),
  'full-backup': systemSettingsTab('完整備份', <FullBackupPage />),
  // 存檔與還原原本獨立一頁，已移到系統設定
  'legacy-versions': {
    title: '專案存檔與還原',
    element: <Navigate to="/engineering/system/versions" replace />,
  },
  // 費率原本獨立一頁，已移到能源管理
  'legacy-tariffs': {
    title: '費率',
    element: <Navigate to="/engineering/graphics/energy/tariffs" replace />,
  },
  'tariff-rates': {
    title: '能源管理費率',
    element: (
      <BackToGraphics>
        <TariffRatesPage />
      </BackToGraphics>
    ),
  },
  'device-templates': {
    title: '設備設定檔編輯器',
    element: <DeviceFileEditor />,
  },
  'legacy-subsystems': {
    title: '工程建置流程',
    element: <Navigate to="/engineering?step=pages" replace />,
  },
  'legacy-schedules': {
    title: '工程建置流程',
    element: <Navigate to="/engineering?step=schedules" replace />,
  },
  'reliability-editor': {
    title: '可靠度分析',
    element: (
      <BackToGraphics>
        <ReliabilityEditor />
      </BackToGraphics>
    ),
  },
  'graphic-editor': { title: editedTitle, element: <GraphicEditor /> },
  'graphic-editor-energy-water': {
    title: () => editedTitle({ subsystemId: 'energy' }),
    element: <GraphicEditor water />,
  },
  'not-found': { title: notFoundTitle, element: <NotFound /> },
};

/** 依路由表代號接上畫面；入口、登入、換密碼與工作區版面由呼叫端提供。 */
export function appRoutes(
  shell: Record<'entry' | 'login' | 'change-password' | 'workspace', ReactNode>,
): RouteObject[] {
  const attach = (routes: readonly RouteObject[]): RouteObject[] =>
    routes.map((route) => {
      const id = route.id ?? '';
      const page = pages[id];
      const element =
        id in shell ? shell[id as keyof typeof shell] : page?.element;
      const handle: PageHandle | undefined = page && { title: page.title };
      return route.index
        ? { id: route.id, index: true, element, handle }
        : {
            ...route,
            element,
            handle,
            children: route.children && attach(route.children),
          };
    });
  return attach(routeTable);
}
