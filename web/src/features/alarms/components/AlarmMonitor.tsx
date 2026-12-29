import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import { useAcknowledgeAlarm } from '../hooks/use-acknowledge-alarm';
import { useRingingAlarms } from '../hooks/use-ringing-alarms';
import type { AlarmEvent } from '../model/alarm-event';
import { jumpHref } from '../model/auto-jump';
import { timeText } from './AlarmLine';
import { AlarmFlash, AlarmToast, AlarmToasts } from './AlarmToast';
import './alarms.css';

/** 同時最多顯示幾則通知，其餘以連結列出則數 */
const visibleToasts = 3;

/**
 * 監控區常駐：收到警報事件時依等級閃爍畫面四周、在右下角通知並播放警報聲，並讓警報清單重新讀取。
 * 任何人確認後停止該警報的通知與聲音；開啟頁面、斷線恢復與他人全部確認後，向伺服器補齊未確認的警報。
 * 大量警報只收到最急迫的內容，其餘的則數與重複發聲依伺服器的未確認則數。
 */
export function AlarmMonitor() {
  const { shown, total, flash, endFlash, drop, close } = useRingingAlarms();
  const waiting = total - visibleToasts;
  return (
    <>
      {flash && <AlarmFlash level={flash} onDone={endFlash} />}
      {shown.length > 0 && (
        <AlarmToasts>
          {shown.slice(0, visibleToasts).map((alarm) => (
            <EventToast
              key={alarm.id}
              alarm={alarm}
              onClose={() => close(alarm)}
              onAcknowledged={() => drop(alarm)}
            />
          ))}
          {waiting > 0 && (
            <Link className="alarm-toasts__more" to="/monitoring/alarms">
              另有 {waiting} 則，查看即時警報
            </Link>
          )}
        </AlarmToasts>
      )}
    </>
  );
}

function EventToast({
  alarm,
  onClose,
  onAcknowledged,
}: {
  alarm: AlarmEvent;
  onClose: () => void;
  onAcknowledged: () => void;
}) {
  const { data: session } = useQuery(sessionQuery);
  const acknowledge = useAcknowledgeAlarm(onAcknowledged);
  const place = [alarm.pageName, alarm.equipmentName].filter(Boolean);
  return (
    <AlarmToast
      level={alarm.level}
      title={alarm.text}
      href={alarm.href ? jumpHref(alarm.href) : '/monitoring/alarms'}
      onClose={onClose}
      actions={
        session?.canControl && (
          <>
            <button
              type="button"
              className="primary"
              aria-label="確認警報"
              disabled={acknowledge.isPending}
              onClick={() => acknowledge.mutate(alarm.id)}
            >
              確認
            </button>
            {acknowledge.isError && (
              <span className="field-error" role="alert">
                確認失敗，請再試一次。
              </span>
            )}
          </>
        )
      }
    >
      <span>
        {[place.join('／'), timeText(alarm.raisedAt)]
          .filter(Boolean)
          .join(' · ')}
      </span>
      {session?.visitor && <span>確認警報需要登入</span>}
    </AlarmToast>
  );
}
