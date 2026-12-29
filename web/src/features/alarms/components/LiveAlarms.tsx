import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { alarmCountsQuery, urgentAlarmsQuery } from '../api/alarm-queries';
import { activeCount } from '../model/alarm-counts';
import { AlarmLine, Pending } from './AlarmLine';
import { LatestAlarm } from './LatestAlarm';
import { LiveAlarmList } from './LiveAlarmList';
import './alarm-step.css';
import './alarms.css';

/** 監控總覽列出的則數 */
const summarySize = 5;

/** 監控總覽：最急迫的幾則，其餘到即時警報頁查看。 */
function AlarmSummary() {
  const { data: counts } = useQuery(alarmCountsQuery());
  const { data: alarms, isError } = useQuery(urgentAlarmsQuery(summarySize));
  const total = counts ? activeCount(counts) : 0;
  return (
    <section className="panel wide" data-wide>
      <div className="alarm-section-heading">
        <h2>即時警報</h2>
        <Link to="/monitoring/alarms">
          查看即時警報{total > summarySize && `（${total}）`}
        </Link>
      </div>
      {!alarms ? (
        <Pending failed={isError} />
      ) : (
        alarms.length === 0 && <p>目前沒有警報。</p>
      )}
      <ul className="alarm-lines">
        {alarms?.map((item) => (
          <AlarmLine key={item.id} item={item} />
        ))}
      </ul>
    </section>
  );
}

/** 監控總覽、即時警報與警報詳情。 */
export function LiveAlarms({ view }: { view: 'summary' | 'live' | 'event' }) {
  if (view === 'summary') return <AlarmSummary />;
  return view === 'live' ? <LiveAlarmList /> : <LatestAlarm />;
}
