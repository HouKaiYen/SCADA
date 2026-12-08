import { PreviewAlarms } from '../features/alarms/PreviewAlarms';
import { PreviewSubsystemList } from '../features/subsystems/PreviewSubsystemList';

export function PreviewOverview() {
  return (
    <div className="overview">
      <PreviewSubsystemList />
      <PreviewAlarms view="summary" />
      <a className="panel overview-entry" href="/monitoring/alarms/history">
        <h2>警報歷史</h2>
        <span aria-hidden="true">→</span>
      </a>
      <a className="panel overview-entry" href="/monitoring/schedules">
        <h2>排程設定</h2>
        <span aria-hidden="true">→</span>
      </a>
    </div>
  );
}
