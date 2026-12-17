import { useNavigate } from 'react-router';
import { loadReactions } from '../api/alarm-store';
import { jumpHref, latestToJump, loadAlarmLog } from '../model/auto-jump';
import { useAutoJump } from '../hooks/use-auto-jump';
import { useAutoJumpPreference } from '../hooks/use-auto-jump-preference';
import './alarm-step.css';

/**
 * 監控區導覽列右側常駐的「自動跳頁」開關：打開時立刻跳到最新一則未確認的警報；之後停留在監控總覽時，新警報發生才切到目標畫面；
 * 關閉時不管在哪都不切換。哪些等級會跳由工程人員在「警報」設定。
 */
export function AutoJumpSwitch({ onOverview }: { onOverview: boolean }) {
  const [enabled, setEnabled] = useAutoJumpPreference();
  const navigate = useNavigate();
  // 新警報只在停留於監控總覽時才自動切換
  useAutoJump(enabled && onOverview);
  return (
    <div className="auto-jump">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        title="打開時先跳到最新一則未確認的警報；之後停留在監控總覽時，新警報發生會自動切到警報畫面"
        onClick={() => {
          setEnabled(!enabled);
          // 打開的那一刻直接跳到最新一則未確認的警報；之後只有新警報才跳
          const latest =
            !enabled && latestToJump(loadAlarmLog(), loadReactions());
          if (latest && latest.href) navigate(jumpHref(latest.href));
        }}
      >
        <span className="auto-jump__track" aria-hidden="true" />
        警報自動跳頁：{enabled ? '開' : '關'}
      </button>
    </div>
  );
}
