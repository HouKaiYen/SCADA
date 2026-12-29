import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { canViewSubsystem, sessionQuery } from '@/features/auth';
import { AlarmLevelBadge } from '@/shared/ui';
import { latestAlarmQuery } from '../api/alarm-queries';
import { useAcknowledgeButton } from '../hooks/use-acknowledge-button';
import { jumpHref } from '../model/auto-jump';
import { confirmedText, dateText, Pending, timeText } from './AlarmLine';

/** 最近發生的一則警報。 */
export function LatestAlarm() {
  const { data: session } = useQuery(sessionQuery);
  const { data: latest, isError } = useQuery(latestAlarmQuery);
  const { onAcknowledge, failure } = useAcknowledgeButton();
  if (latest === undefined)
    return (
      <section className="panel">
        <Pending failed={isError} />
      </section>
    );
  if (!latest) return <p className="panel">目前沒有警報。</p>;
  const confirm = onAcknowledge(latest.id);
  return (
    <section className="panel">
      <h2>警報事件詳情</h2>
      <p>
        <AlarmLevelBadge level={latest.level} />
      </p>
      <strong>{latest.title}</strong>
      <p>
        {timeText(latest.raisedAt)} · {latest.location}
      </p>
      {latest.rule && <p>由連動觸發：{latest.rule}</p>}
      {latest.recoveredAt && <p>已復歸 · {dateText(latest.recoveredAt)}</p>}
      <p>{confirmedText(latest)}</p>
      {failure}
      <div className="actions">
        {latest.href && canViewSubsystem(session, latest.subsystemId) && (
          <Link to={jumpHref(latest.href)}>開啟對應圖控</Link>
        )}
        {!latest.acknowledgedAt && confirm && (
          <button className="primary" onClick={confirm}>
            確認警報
          </button>
        )}
      </div>
    </section>
  );
}
