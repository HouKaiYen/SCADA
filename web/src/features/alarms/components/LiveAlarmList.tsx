import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { sessionQuery } from '@/features/auth';
import { siteInfo } from '@/features/equipment';
import type { AlarmScope } from '../api/alarm-source';
import { useAcknowledgeAll } from '../hooks/use-acknowledge-all';
import { useAcknowledgeButton } from '../hooks/use-acknowledge-button';
import { useLiveAlarms } from '../hooks/use-live-alarms';
import { activeCount, unacknowledgedCount } from '../model/alarm-counts';
import { alarmLevels } from '../model/alarm-rows';
import { AlarmLine, Pending } from './AlarmLine';
import { FilterSelect } from './FilterSelect';

/** 即時警報頁：依等級與子系統篩選，分批列出仍在觸發或未確認的警報，並可一次全部確認。 */
export function LiveAlarmList() {
  const [scope, setScope] = useState<AlarmScope>({});
  const { data: session } = useQuery(sessionQuery);
  const { alarms, counts, failed, more } = useLiveAlarms(scope);
  const { onAcknowledge, failure } = useAcknowledgeButton();
  const { enabledSubsystems } = siteInfo();
  const subsystem = enabledSubsystems.find(({ id }) => id === scope.subsystem);
  const filtered = !!(scope.level || scope.subsystem);
  const { acknowledgeAll, pending, notice } = useAcknowledgeAll(
    scope,
    [subsystem?.name, scope.level && `${scope.level}等級`]
      .filter(Boolean)
      .join('・'),
  );
  const nothingWaiting = !!counts && unacknowledgedCount(counts) === 0;
  return (
    <section className="panel">
      <h2>即時警報</h2>
      <div className="filter-bar">
        <FilterSelect
          label="等級"
          value={scope.level}
          choices={alarmLevels.map((level) => ({ id: level, name: level }))}
          onChange={(level) =>
            setScope({
              ...scope,
              level: alarmLevels.find((item) => item === level),
            })
          }
        />
        <FilterSelect
          label="子系統"
          value={scope.subsystem}
          choices={enabledSubsystems}
          onChange={(id) => setScope({ ...scope, subsystem: id })}
        />
        {session?.canControl && (
          <button
            type="button"
            disabled={!counts || nothingWaiting || pending}
            title={nothingWaiting ? '沒有未確認的警報' : undefined}
            onClick={acknowledgeAll}
          >
            全部確認
          </button>
        )}
      </div>
      {failure}
      {notice}
      {alarms ? (
        <p className="alarm-history__count" aria-live="polite">
          {alarms.length > 0
            ? counts && `共 ${activeCount(counts)} 則`
            : filtered
              ? '沒有符合條件的警報。'
              : '目前沒有警報。'}
        </p>
      ) : (
        <Pending failed={failed} />
      )}
      <ul className="alarm-lines list-scroll">
        {alarms?.map((item) => (
          <AlarmLine
            key={item.id}
            item={item}
            onAcknowledge={onAcknowledge(item.id)}
          />
        ))}
      </ul>
      {more}
    </section>
  );
}
