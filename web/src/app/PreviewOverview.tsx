import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  canViewReliability,
  canViewSubsystem,
  sessionQuery,
} from '@/features/auth';
import { LoadSheddingDisabledCard } from '@/features/energy';
import { LiveAlarms } from '@/features/alarms';
import {
  SubsystemList,
  SubsystemStatus,
  useOverview,
} from '@/features/subsystems';

export function PreviewOverview() {
  const { data: session } = useQuery(sessionQuery);
  const overview = useOverview();
  return (
    <div className="overview">
      <SubsystemList
        canView={(id) => canViewSubsystem(session, id)}
        showReliability={canViewReliability(session)}
        detail={(id) => {
          const summary = overview.summaryOf(id);
          return summary && <SubsystemStatus summary={summary} />;
        }}
      />
      {overview.failed && (
        <p className="panel wide field-error" role="alert">
          無法讀取子系統狀態。
        </p>
      )}
      {/* 後端尚無即時需量與卸載狀態，顯示規格的未啟用狀態 */}
      {(!session?.visitor || canViewSubsystem(session, 'energy')) && (
        <LoadSheddingDisabledCard />
      )}
      <LiveAlarms view="summary" />
      <Link className="panel overview-entry" to="/monitoring/alarms/history">
        <h2>警報歷史</h2>
        <span aria-hidden="true">→</span>
      </Link>
      <Link className="panel overview-entry" to="/monitoring/schedules">
        <h2>{session?.visitor ? '排程' : '排程與連動'}</h2>
        <span aria-hidden="true">→</span>
      </Link>
      {!session?.visitor && (
        <Link className="panel overview-entry" to="/monitoring/communication">
          <h2>通訊狀態</h2>
          <span aria-hidden="true">→</span>
        </Link>
      )}
      <Link className="panel overview-entry" to="/monitoring/records">
        <h2>紀錄</h2>
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
