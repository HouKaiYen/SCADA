import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Link } from 'react-router';
import {
  canViewReliability,
  canViewSubsystem,
  sessionQuery,
} from '@/features/auth';
import { demandStateQuery, LoadSheddingCard } from '@/features/energy';
import { LiveAlarms } from '@/features/alarms';
import {
  SubsystemList,
  SubsystemStatus,
  useOverview,
} from '@/features/subsystems';

export function Overview() {
  const { data: session } = useQuery(sessionQuery);
  const overview = useOverview();
  const client = useQueryClient();
  const demand = overview.loadShedding;
  const demandKey = demand && `${demand.demandKw}/${demand.stage}`;
  // 推送的需量或階段改變時，卡片立即重讀；事件與命令結果仍由卡片自己定期讀取
  useEffect(() => {
    if (demandKey)
      void client.invalidateQueries({ queryKey: demandStateQuery.queryKey });
  }, [client, demandKey]);
  return (
    <div className="overview">
      <SubsystemList
        canView={(id) => canViewSubsystem(session, id)}
        showReliability={canViewReliability(session)}
        detail={(id) => {
          const summary = overview.summaryOf(id);
          if (summary) return <SubsystemStatus summary={summary} />;
          // 讀到前先保留狀態列的高度
          return overview.loading && <span className="subsystem-summary" />;
        }}
      />
      {overview.failed && (
        <p className="panel wide field-error" role="alert">
          無法讀取子系統狀態。
        </p>
      )}
      <LoadSheddingCard />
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
