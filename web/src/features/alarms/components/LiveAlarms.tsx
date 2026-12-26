import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { canViewSubsystem, sessionQuery } from '@/features/auth';
import { AlarmLevelBadge, Toast } from '@/shared/ui';
import { activeAlarmsQuery, alarmHistoryQuery } from '../api/alarm-queries';
import { useAcknowledgeAlarm } from '../hooks/use-acknowledge-alarm';
import { useShownAlarms } from '../hooks/use-shown-alarms';
import { jumpHref } from '../model/auto-jump';
import {
  AlarmLine,
  confirmedText,
  dateText,
  Pending,
  timeText,
} from './AlarmLine';
import './alarm-step.css';
import './alarms.css';

/** 監控總覽與即時警報：伺服器上仍在觸發或未確認的警報。 */
export function LiveAlarms({ view }: { view: 'summary' | 'live' | 'event' }) {
  const { data: session } = useQuery(sessionQuery);
  const { data: alarms, isError } = useQuery(
    view === 'event' ? alarmHistoryQuery : activeAlarmsQuery,
  );
  const { shown, more } = useShownAlarms(alarms);
  const acknowledge = useAcknowledgeAlarm();
  const onAcknowledge = (id: string) =>
    session?.canControl ? () => acknowledge.mutate(id) : undefined;
  const failure = acknowledge.isError && (
    <Toast
      key={acknowledge.submittedAt}
      tone="error"
      sticky
      title="確認失敗，請再試一次。"
      onClose={() => acknowledge.reset()}
    />
  );

  if (view === 'event') {
    if (!alarms)
      return (
        <section className="panel">
          <Pending failed={isError} />
        </section>
      );
    const latest = alarms[0];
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

  const summary = view === 'summary';
  return (
    <section
      className={summary ? 'panel wide' : 'panel'}
      data-wide={summary ? undefined : true}
    >
      {summary ? (
        <div className="alarm-section-heading">
          <h2>即時警報</h2>
          <Link to="/monitoring/alarms">
            查看即時警報{alarms && alarms.length > 5 && `（${alarms.length}）`}
          </Link>
        </div>
      ) : (
        <h2>即時警報</h2>
      )}
      {failure}
      {!alarms ? (
        <Pending failed={isError} />
      ) : (
        alarms.length === 0 && <p>目前沒有警報。</p>
      )}
      <ul className={summary ? 'alarm-lines' : 'alarm-lines list-scroll'}>
        {(summary ? alarms?.slice(0, 5) : shown)?.map((item) => (
          <AlarmLine
            key={item.id}
            item={item}
            onAcknowledge={summary ? undefined : onAcknowledge(item.id)}
          />
        ))}
      </ul>
      {!summary && more}
    </section>
  );
}
