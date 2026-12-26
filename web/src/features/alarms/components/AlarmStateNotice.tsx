import { useQuery } from '@tanstack/react-query';
import { activeAlarmsQuery } from '../api/alarm-queries';
import './alarm-state-notice.css';

/** 監控畫面的警報狀態取自伺服器；讀不到時明講，避免把沒有標示誤認為正常。 */
export function AlarmStateNotice() {
  const { isError } = useQuery(activeAlarmsQuery);
  return isError ? (
    <span className="alarm-state-notice" role="alert">
      無法讀取警報狀態，圖面與卡片的警報標示可能不是最新的。
    </span>
  ) : null;
}
