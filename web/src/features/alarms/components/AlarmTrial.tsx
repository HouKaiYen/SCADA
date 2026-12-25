import { useEffect } from 'react';
import type { AlarmLevel } from '@/features/equipment';
import { playAlarmSound } from '../model/alarm-sound';
import type { AlarmReaction } from '../api/alarm-store';
import { AlarmFlash, AlarmToast, AlarmToasts } from './AlarmToast';

export type Trial = {
  readonly level: AlarmLevel;
  readonly title: string;
  /** 合併警報的觸發點位 */
  readonly sources?: readonly string[];
  /** 自動切換的圖控，例如「消防／3F」 */
  readonly page?: string;
  /** 自動切換的監控畫面網址；沒有目標時不切換 */
  readonly href?: string;
  /** 沒有目標的原因 */
  readonly stay?: string;
};

/** 依設定試播警報發生時的反應；不產生警報、不留下紀錄，也不切換畫面。 */
export function AlarmTrial({
  trial,
  reaction,
  onClose,
}: {
  trial: Trial;
  reaction: AlarmReaction;
  onClose: () => void;
}) {
  const { popup, sound, jump } = reaction;
  useEffect(() => playAlarmSound(sound), [sound]);

  if (!popup)
    return (
      <p className="alarm-trial" role="status">
        <span className="alarm-badge" data-level={trial.level}>
          {trial.level}
        </span>
        <span>
          {trial.title}：不顯示通知，只列入即時警報
          {sound !== 'none' && '並發出聲音'}
          {jump && trial.href && `，畫面自動切到 ${trial.page}`}。
          {jump && trial.stay}
        </span>
        {jump && trial.href && (
          <a href={trial.href} target="_blank" rel="noreferrer">
            前往
          </a>
        )}
        <button type="button" onClick={onClose}>
          結束試播
        </button>
      </p>
    );
  return (
    <>
      <AlarmFlash level={trial.level} />
      <AlarmToasts>
        <AlarmToast
          level={trial.level}
          label="試播"
          title={trial.title}
          href={trial.href}
          newTab
          onClose={onClose}
          actions={
            <button type="button" className="primary" onClick={onClose}>
              結束試播{sound === 'repeat' && '並停止聲音'}
            </button>
          }
        >
          {trial.sources && <span>觸發點位：{trial.sources.join('、')}</span>}
          {jump && trial.href && <span>同時將畫面切到「{trial.page}」。</span>}
          {jump && trial.stay && <span>{trial.stay}</span>}
        </AlarmToast>
      </AlarmToasts>
    </>
  );
}
