import { useQuery } from '@tanstack/react-query';
import { useId, useRef } from 'react';
import { Link } from 'react-router';
import { canViewSubsystem, sessionQuery } from '@/features/auth';
import { AlarmLevelBadge } from '@/shared/ui';
import type { Alarm } from '../api/alarm-source';
import { activeAlarmsQuery } from '../api/alarm-queries';
import { useShownAlarms } from '../hooks/use-shown-alarms';
import { jumpHref } from '../model/auto-jump';
import { AlarmStatus, Pending, timeText } from './AlarmLine';
import './alarm-bell.css';

const listHref = '/monitoring/alarms';

function bellLabel(alarms: readonly Alarm[] | undefined, failed: boolean) {
  if (!alarms) return failed ? '即時警報無法讀取' : '即時警報讀取中';
  if (alarms.length === 0) return '目前沒有即時警報';
  const waiting = alarms.filter((item) => !item.acknowledgedAt).length;
  return `即時警報 ${alarms.length} 則，${waiting ? `${waiting} 則尚未確認` : '都已確認'}`;
}

/** 頂端列的警報鈴鐺：顯示即時警報則數，點開列出全部，點一則跳到它的圖控。 */
export function AlarmBell() {
  const id = useId();
  const popup = useRef<HTMLDivElement>(null);
  const { data: session } = useQuery(sessionQuery);
  const { data: alarms, isError } = useQuery(activeAlarmsQuery);
  const { shown, more } = useShownAlarms(alarms);
  const label = bellLabel(alarms, isError);
  const close = () => popup.current?.hidePopover();
  return (
    <>
      <button
        type="button"
        className="alarm-bell"
        popoverTarget={id}
        aria-label={label}
        title={label}
        data-waiting={alarms?.some((item) => !item.acknowledgedAt) || undefined}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21.5h4M12 5V3" />
        </svg>
        {alarms ? alarms.length > 0 && <b>{alarms.length}</b> : isError && '?'}
      </button>
      <div
        ref={popup}
        id={id}
        popover="auto"
        className="alarm-bell__popup"
        role="region"
        aria-label="即時警報清單"
      >
        <div className="alarm-bell__heading">
          <strong>即時警報{alarms && `（${alarms.length}）`}</strong>
          <Link to={listHref} onClick={close}>
            開啟即時警報頁
          </Link>
        </div>
        {!alarms ? (
          <Pending failed={isError} />
        ) : (
          alarms.length === 0 && <p>目前沒有警報。</p>
        )}
        <ul>
          {shown?.map((item) => (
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
