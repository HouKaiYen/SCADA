import {
  PreviewAlarmHistory,
  PreviewAlarms,
} from '../features/alarms/PreviewAlarms';
import { PreviewGraphic } from '../features/graphics/PreviewGraphics';
import { PreviewSchedules } from '../features/schedules/PreviewSchedules';
import { PreviewSubsystemList } from '../features/subsystems/PreviewSubsystemList';
import { PreviewSubsystemSettings } from '../features/subsystems/PreviewSubsystems';
import {
  isConfigured,
  subsystems,
} from '../features/subsystems/preview-subsystems';
import { PreviewOverview } from './PreviewOverview';

export function resolvePreviewRoute(path: string) {
  switch (path) {
    case '/monitoring':
      return { title: '案場總覽', content: <PreviewOverview /> };
    case '/monitoring/alarms':
      return { title: '即時警報', content: <PreviewAlarms view="live" /> };
    case '/monitoring/alarms/history':
      return {
        title: '警報歷史',
        content: <PreviewAlarmHistory summary={false} />,
      };
    case '/monitoring/alarms/event':
      return { title: '警報詳情', content: <PreviewAlarms view="event" /> };
    case '/monitoring/schedules':
      return {
        title: '排程設定',
        content: <PreviewSchedules detail={false} />,
      };
    case '/monitoring/schedules/lighting':
      return { title: '排程詳情', content: <PreviewSchedules detail /> };
    case '/engineering':
      return {
        title: '工程工作區',
        content: (
          <div className="overview">
            <section className="panel">
              <h2>案場設定</h2>
              <a href="/engineering/subsystems">配置子系統</a>
            </section>
            <section className="panel">
              <h2>排程維護</h2>
              <a href="/engineering/schedules">維護照明排程</a>
            </section>
            <PreviewSubsystemList editing />
          </div>
        ),
      };
    case '/engineering/subsystems':
      return { title: '子系統配置', content: <PreviewSubsystemSettings /> };
    case '/engineering/schedules':
      return {
        title: '排程維護',
        content: <PreviewSchedules detail editing />,
      };
    default: {
      const parts = path.split('/');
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
          content: <PreviewGraphic subsystem={item} editing={editing} />,
        };
      }
      return {
        title: '找不到頁面',
        content: <a href="/monitoring">返回監控總覽</a>,
      };
    }
  }
}
