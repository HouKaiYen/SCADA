import { PreviewAlarmHistory, PreviewAlarms } from '@/features/alarms';
import { AlarmLocationView } from '@/features/alarm-location/AlarmLocationView';
import { monitoringControlSummary } from './pages/control-summary';
import { ElevatorEditor } from '@/features/elevator/ElevatorEditor';
import { ElevatorMonitor } from '@/features/elevator/ElevatorMonitor';
import { EnergyEditor } from '@/features/energy/EnergyEditor';
import { EnergyMonitor } from '@/features/energy/EnergyMonitor';
import { PreviewGraphic } from './pages/graphics/PreviewGraphics';
import { ReliabilityEditor } from '@/features/reliability/ReliabilityEditor';
import { ReliabilityReport } from '@/features/reliability/ReliabilityReport';
import { PreviewSchedules } from '@/features/schedules/PreviewSchedules';
import { ScheduleAutomationTabs } from './pages/ScheduleAutomationTabs';
import { LicensePage } from '@/features/licensing/LicensePage';
import { DeviceFileEditor } from '@/features/device-templates';
import { OperationLog } from '@/features/operation-log/OperationLog';
import { isConfigured, subsystems } from '@/features/subsystems';
import {
  EngineeringSetup,
  RedirectToStep,
} from './pages/setup/EngineeringSetup';
import { PreviewOverview } from './PreviewOverview';

export function resolvePreviewRoute(path: string) {
  switch (path) {
    case '/monitoring':
      return { title: '案場總覽', content: <PreviewOverview /> };
    case '/monitoring/alarm-location':
      return {
        title: '警報位置與攝影機',
        content: (
          <AlarmLocationView controlSummary={monitoringControlSummary} />
        ),
      };
    case '/monitoring/alarms':
      return { title: '即時警報', content: <PreviewAlarms view="live" /> };
    case '/monitoring/alarms/history':
      return {
        title: '警報歷史',
        content: <PreviewAlarmHistory />,
      };
    case '/monitoring/alarms/event':
      return { title: '警報詳情', content: <PreviewAlarms view="event" /> };
    case '/monitoring/operation-log':
      return { title: '操作紀錄', content: <OperationLog /> };
    case '/monitoring/schedules':
      return {
        title: '排程與連動',
        content: <ScheduleAutomationTabs editing={false} />,
      };
    case '/monitoring/schedules/lighting':
      return { title: '排程詳情', content: <PreviewSchedules detail /> };
    case '/monitoring/reliability':
      return { title: '可靠度分析', content: <ReliabilityReport /> };
    case '/engineering/graphics/reliability':
      return {
        title: '可靠度分析',
        content: (
          <>
            <p>
              <a href="/engineering?step=graphics">← 返回建置流程：圖控</a>
            </p>
            <ReliabilityEditor />
          </>
        ),
      };
    case '/engineering/license':
      return { title: '軟體授權', content: <LicensePage /> };
    case '/engineering/device-files':
      return { title: '設備設定檔編輯器', content: <DeviceFileEditor /> };
    case '/engineering':
      return { title: '工程建置流程', content: <EngineeringSetup /> };
    case '/engineering/subsystems':
      return {
        title: '工程建置流程',
        content: <RedirectToStep step="floors" />,
      };
    case '/engineering/schedules':
      return {
        title: '工程建置流程',
        content: <RedirectToStep step="schedules" />,
      };
    default: {
      // 能源管理分為電表（預設）與水表兩個頁面
      const water = path.endsWith('/energy/water');
      const parts = (water ? path.slice(0, -'/water'.length) : path).split('/');
      const meterKind = water ? 'water' : 'electric';
      const item = subsystems.find(({ id }) => id === parts[3]);
      const editing = parts[1] === 'engineering' && parts[2] === 'graphics';
      if (
        item &&
        parts.length === 4 &&
        (editing ||
          (parts[1] === 'monitoring' &&
            parts[2] === 'subsystems' &&
            isConfigured(item.id)))
      ) {
        return {
          title: item.name,
          content: editing ? (
            <>
              <p>
                <a href="/engineering?step=graphics">← 返回建置流程：圖控</a>
              </p>
              {item.id === 'energy' ? (
                <EnergyEditor kind={meterKind} />
              ) : item.id === 'elevator' ? (
                <ElevatorEditor />
              ) : (
                <PreviewGraphic subsystem={item} editing />
              )}
            </>
          ) : item.id === 'energy' ? (
            <EnergyMonitor kind={meterKind} />
          ) : item.id === 'elevator' ? (
            <ElevatorMonitor />
          ) : (
            <PreviewGraphic subsystem={item} editing={false} />
          ),
        };
      }
      return {
        title: '找不到頁面',
        content: <a href="/monitoring">返回監控總覽</a>,
      };
    }
  }
}
