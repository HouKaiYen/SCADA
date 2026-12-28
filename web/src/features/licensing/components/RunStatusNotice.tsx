import { useQuery } from '@tanstack/react-query';
import { runStatusQuery } from '../api/license-queries';
import { runNotice } from '../model/run-status';
import { RenewTrialButton } from './RenewTrialButton';
import './run-status.css';

/** 導覽列提示：試用剩餘時間、授權隨身碟移除與即將到期；正常時不顯示。 */
export function RunStatusNotice() {
  const { data } = useQuery(runStatusQuery);
  const notice = data && runNotice(data, new Date());
  if (!notice) return null;
  return (
    <>
      <span
        className="run-status"
        data-urgent={notice.urgent || undefined}
        role={notice.urgent ? 'alert' : 'status'}
      >
        {notice.text}
      </span>
      {!data.running && <RenewTrialButton label="再次啟用試用" />}
    </>
  );
}
