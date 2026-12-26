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
import { AlarmHistory, LiveAlarms } from '@/features/alarms';
import { AlarmLocationPage } from '@/features/alarm-location';
import { CommunicationStatusPage } from '@/features/communication';
import { DeviceFileEditor } from '@/features/device-templates';
import { ElevatorEditor, ElevatorMonitor } from '@/features/elevator';
import {
  EnergyEditor,
  EnergyMonitor,
  TariffRatesPage,
} from '@/features/energy';
import { ConfigVersionsPage } from '@/features/config-versions';
import { LicensePage } from '@/features/licensing';
import { RecordsPage } from '@/features/operation-log';
import { ReliabilityEditor, ReliabilityReport } from '@/features/reliability';
import { isConfigured, subsystems } from '@/features/subsystems';
import { monitoringControlSummary } from './pages/control-summary';
import { EquipmentIconGallery } from './pages/gallery/EquipmentIconGallery';
import { GraphicPage } from './pages/graphics/GraphicPages';
import { ScheduleAutomationTabs } from './pages/ScheduleAutomationTabs';
import { EngineeringSetup } from './pages/setup/EngineeringSetup';
import { Overview } from './Overview';
import { routeTable } from './route-table';
import type { PageHandle } from './page-title';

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
  if (item.id === 'elevator')
    return <ElevatorMonitor controlSummary={monitoringControlSummary} />;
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
        <ElevatorEditor controlSummary={monitoringControlSummary} />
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
    element: <AlarmLocationPage controlSummary={monitoringControlSummary} />,
  },
  'live-alarms': { title: '即時警報', element: <LiveAlarms view="live" /> },
  'alarm-history': { title: '警報歷史', element: <AlarmHistory /> },
  'alarm-event': { title: '警報詳情', element: <LiveAlarms view="event" /> },
  records: { title: '紀錄', element: <RecordsPage /> },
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
  license: { title: '軟體授權', element: <LicensePage /> },
  'config-versions': {
    title: '設定存檔與還原',
    element: <ConfigVersionsPage />,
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
