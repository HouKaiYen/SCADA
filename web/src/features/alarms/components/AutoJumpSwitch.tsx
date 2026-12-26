import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { canViewSubsystem, sessionQuery } from '@/features/auth';
import { loadLiveAlarms } from '../api/alarm-source';
import { alarmLevels } from '../model/alarm-rows';
import { jumpHref } from '../model/auto-jump';
import { useAlarmReactions } from '../hooks/use-alarm-reactions';
import { useAutoJump } from '../hooks/use-auto-jump';
import { useAutoJumpPreference } from '../hooks/use-auto-jump-preference';
import './alarm-step.css';
import { Switch } from '@/shared/ui';

/**
 * 監控區導覽列右側常駐的「自動跳頁」開關：打開時立刻跳到等級最高、同等級中最新的一則未確認警報；之後停留在監控總覽時，新警報發生才切到目標畫面；
 * 關閉時不管在哪都不切換。哪些等級會跳由工程人員在「警報」設定。
 */
export function AutoJumpSwitch({ onOverview }: { onOverview: boolean }) {
  const [enabled, setEnabled] = useAutoJumpPreference();
  const navigate = useNavigate();
  const { data: session } = useQuery(sessionQuery);
  const reactions = useAlarmReactions();
  // 新警報只在停留於監控總覽時才自動切換
  useAutoJump(enabled && onOverview);
  // 打開的那一刻直接跳到最急的一則未確認警報；之後只有新警報才跳
  async function jumpToLatest() {
    for (const level of alarmLevels.filter((item) => reactions[item].jump)) {
      const waiting = await loadLiveAlarms({
        level,
        acknowledged: false,
        order: 'newest',
      });
      const latest = waiting.find(
        (item) => item.href && canViewSubsystem(session, item.subsystemId),
      );
      if (latest?.href) return navigate(jumpHref(latest.href));
    }
  }
  return (
    <div className="auto-jump">
      警報自動跳頁
      <Switch
        small
        label="警報自動跳頁"
        on={enabled}
        onText="開"
        offText="關"
        title="打開時先跳到等級最高、同等級中最新的一則未確認警報；之後停留在監控總覽時，新警報發生會自動切到警報畫面"
        onToggle={() => {
          setEnabled(!enabled);
          // 讀不到清單時不切換，開關仍然打開
          if (!enabled) void jumpToLatest().catch(() => undefined);
        }}
      />
    </div>
  );
}
