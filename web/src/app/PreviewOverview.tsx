import {
  PreviewAlarmHistory,
  PreviewAlarms,
} from '../features/alarms/PreviewAlarms';
import { PreviewSubsystemList } from '../features/subsystems/PreviewSubsystemList';

export function PreviewOverview() {
  return (
    <div className="overview">
      <PreviewSubsystemList />
      <PreviewAlarms view="summary" />
      <PreviewAlarmHistory />
      <a className="panel schedule-entry" href="/monitoring/schedules">
        <h2>排程設定</h2>
        <span aria-hidden="true">→</span>
      </a>
    </div>
  );
}
