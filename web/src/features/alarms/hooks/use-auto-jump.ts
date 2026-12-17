import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { loadReactions } from '../api/alarm-store';
import {
  alarmChannelName,
  jumpHref,
  shouldJump,
  type AlarmEvent,
} from '../model/auto-jump';

/** 監控總覽：警報發生時依開關與等級自動切到目標畫面。 */
export function useAutoJump(enabled: boolean) {
  const navigate = useNavigate();
  useEffect(() => {
    const channel = new BroadcastChannel(alarmChannelName);
    channel.onmessage = ({ data }: MessageEvent<AlarmEvent>) => {
      if (
        data.href &&
        shouldJump(data, { enabled, onOverview: true }, loadReactions())
      )
        navigate(jumpHref(data.href));
    };
    return () => channel.close();
  }, [enabled, navigate]);
}
