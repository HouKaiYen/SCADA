import { useNavigate } from 'react-router';
import { jumpHref, shouldJump } from '../model/auto-jump';
import { useAlarmEvents } from './use-alarm-events';
import { useAlarmReactions } from './use-alarm-reactions';

/** 監控總覽：警報發生時依開關與等級自動切到目標畫面。 */
export function useAutoJump(enabled: boolean, blocked?: () => boolean) {
  const navigate = useNavigate();
  const reactions = useAlarmReactions();
  useAlarmEvents((event) => {
    if (
      event.change === 'raised' &&
      event.href &&
      !blocked?.() &&
      shouldJump(event, { enabled, onOverview: true }, reactions)
    )
      navigate(jumpHref(event.href));
  });
}
