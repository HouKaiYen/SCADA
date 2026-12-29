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
import { useRealtime, useRealtimeStatus } from '@/shared/realtime';
import { linkShown } from './route-table';

export function Overview() {
  const { data: session } = useQuery(sessionQuery);
  const overview = useOverview();
  const client = useQueryClient();
  const demand = overview.loadShedding;
  const connected = useRealtimeStatus(useRealtime()) === 'connected';
  const stage = demand?.stage;
  // 需量直接顯示推送的數字；階段改變、斷線與恢復時才重讀各階段與事件，命令結果由卡片自己定期讀取
  useEffect(() => {
    if (stage !== undefined)
      void client.invalidateQueries({ queryKey: demandStateQuery.queryKey });
  }, [client, stage, connected]);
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
      <LoadSheddingCard pushedKw={connected ? demand?.demandKw : undefined} />
      <LiveAlarms view="summary" />
      <Link className="panel overview-entry" to="/monitoring/alarms/history">
        <h2>警報歷史</h2>
        <span aria-hidden="true">→</span>
      </Link>
      <Link className="panel overview-entry" to="/monitoring/schedules">
        <h2>{session?.visitor ? '排程' : '排程與連動'}</h2>
        <span aria-hidden="true">→</span>
      </Link>
      {linkShown(session, '/monitoring/communication') && (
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
