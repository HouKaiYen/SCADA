import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { canViewSubsystem, sessionQuery } from '@/features/auth';
import { AlarmLevelBadge } from '@/shared/ui';
import { alarmCountsQuery } from '../api/alarm-queries';
import { useLiveAlarms } from '../hooks/use-live-alarms';
import {
  activeCount,
  unacknowledgedCount,
  type AlarmCounts,
} from '../model/alarm-counts';
import { jumpHref } from '../model/auto-jump';
import { AlarmStatus, Pending, timeText } from './AlarmLine';
import './alarm-bell.css';

const listHref = '/monitoring/alarms';

function bellLabel(counts: AlarmCounts | undefined, failed: boolean) {
  if (!counts) return failed ? '即時警報無法讀取' : '即時警報讀取中';
  const total = activeCount(counts);
  if (total === 0) return '目前沒有即時警報';
  const waiting = unacknowledgedCount(counts);
  return `即時警報 ${total} 則，${waiting ? `${waiting} 則尚未確認` : '都已確認'}`;
}

/** 頂端列的警報鈴鐺：平時只顯示即時警報則數，點開才分批讀取清單，點一則跳到它的圖控。 */
export function AlarmBell() {
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  const { data: session } = useQuery(sessionQuery);
  const { data: counts, isError } = useQuery(alarmCountsQuery());
  const [opened, setOpened] = useState(false);
  const { alarms, failed, more } = useLiveAlarms({}, opened);
  const total = counts && activeCount(counts);
  const label = bellLabel(counts, isError);
  const close = () => popup.current?.hidePopover();
  return (
    <>
      <button
        type="button"
        className="alarm-bell"
        popoverTarget={id}
        aria-label={label}
        title={label}
        data-waiting={(counts && unacknowledgedCount(counts) > 0) || undefined}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21.5h4M12 5V3" />
        </svg>
        {counts ? !!total && <b>{total}</b> : isError && '?'}
      </button>
      <div
        ref={popup}
        id={id}
        popover="auto"
        className="alarm-bell__popup"
        role="region"
        aria-label="即時警報清單"
        onToggle={(event) => setOpened(event.newState === 'open')}
      >
        <div className="alarm-bell__heading">
          <strong>即時警報{counts && `（${total}）`}</strong>
          <Link to={listHref} onClick={close}>
            開啟即時警報頁
          </Link>
        </div>
        {!alarms ? (
          <Pending failed={failed || isError} />
        ) : (
          alarms.length === 0 && <p>目前沒有警報。</p>
        )}
        <ul>
          {alarms?.map((item) => (
            <li key={item.id}>
              <Link
                className="alarm-bell__item"
                to={
                  item.href && canViewSubsystem(session, item.subsystemId)
                    ? jumpHref(item.href)
                    : listHref
                }
                onClick={close}
              >
                <AlarmLevelBadge level={item.level} />
                <strong>{item.title}</strong>
                <AlarmStatus alarm={item} />
                <small>
                  <time dateTime={item.raisedAt}>
                    {timeText(item.raisedAt)}
                  </time>
                  {item.location && `｜${item.location}`}
                </small>
              </Link>
            </li>
          ))}
        </ul>
        {more}
      </div>
    </>
  );
}
