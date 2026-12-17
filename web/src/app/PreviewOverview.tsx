import { Link } from 'react-router';
import { LoadSheddingCard } from '@/features/energy';
import { LiveAlarms } from '@/features/alarms';
import { SubsystemList } from '@/features/subsystems';

export function PreviewOverview() {
  return (
    <div className="overview">
      <SubsystemList />
      <LoadSheddingCard />
      <LiveAlarms view="summary" />
      <Link className="panel overview-entry" to="/monitoring/alarms/history">
        <h2>警報歷史</h2>
        <span aria-hidden="true">→</span>
      </Link>
      <Link className="panel overview-entry" to="/monitoring/schedules">
        <h2>排程與連動</h2>
        <span aria-hidden="true">→</span>
      </Link>
      <Link className="panel overview-entry" to="/monitoring/operation-log">
        <h2>操作紀錄</h2>
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
