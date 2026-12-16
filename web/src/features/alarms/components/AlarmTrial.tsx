import { useEffect, useRef } from 'react';
import type { AlarmLevel } from '@/features/equipment';
import { playAlarmSound } from '../model/alarm-sound';
import { acknowledgeAlarm, emitAlarm } from '../model/auto-jump';
import type { AlarmReaction } from '../api/alarm-store';

export type Trial = {
  readonly level: AlarmLevel;
  readonly title: string;
  /** 合併警報的觸發點位 */
  readonly sources?: readonly string[];
  /** 自動切換的圖控，例如「消防／3F」 */
  readonly page: string;
  /** 自動切換的監控畫面網址；沒有目標時不切換 */
  readonly href?: string;
};

/** 依設定試播警報發生時的反應；不留下紀錄，也不切換這個畫面（預覽會通知開著監控總覽的分頁）。 */
export function AlarmTrial({
  trial,
  reaction,
  onClose,
}: {
  trial: Trial;
  reaction: AlarmReaction;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { popup, sound, jump } = reaction;
  useEffect(() => {
    if (popup) dialog.current?.showModal();
    return playAlarmSound(sound);
  }, [popup, sound]);
  // 預覽：同時送出一則模擬警報，開著監控總覽的其他分頁會依自動跳頁的設定切換；
  // 開發模式會執行兩次 effect，以 ref 確保每次試播只送一則
  const emitted = useRef<{ trial: Trial; id: string }>(undefined);
  useEffect(() => {
    if (emitted.current?.trial === trial) return;
    emitted.current = {
      trial,
      id: emitAlarm({
        level: trial.level,
        title: trial.title,
        href: trial.href,
      }),
    };
  }, [trial]);
  const acknowledge = () => {
    if (emitted.current) acknowledgeAlarm(emitted.current.id);
    dialog.current?.close();
  };

  if (!popup)
    return (
      <p className="alarm-trial" role="status">
        <span className="alarm-badge" data-level={trial.level}>
          {trial.level}
        </span>
        <span>
          {trial.title}：不跳出視窗，只列入即時警報
          {sound !== 'none' && '並發出聲音'}
          {jump && trial.href && `，畫面自動切到 ${trial.page}`}。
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
    <dialog
      ref={dialog}
      className="alarm-popup"
      data-level={trial.level}
      aria-labelledby="alarm-popup-title"
      onClose={onClose}
    >
      <p className="alarm-popup__level">
        <span className="alarm-badge" data-level={trial.level}>
          {trial.level}
        </span>
        試播：預覽會送出一則模擬警報
      </p>
      <h3 id="alarm-popup-title">{trial.title}</h3>
      {trial.sources && (
        <>
          <p>觸發點位</p>
          <ul>
            {trial.sources.map((source) => (
              <li key={source}>{source}</li>
            ))}
          </ul>
        </>
      )}
      {jump && trial.href && (
        <p>
          同時將畫面切到「{trial.page}」。{' '}
          <a href={trial.href} target="_blank" rel="noreferrer">
            前往
          </a>
        </p>
      )}
      <button type="button" className="primary" onClick={acknowledge}>
        確認警報{sound === 'repeat' && '並停止聲音'}
      </button>
    </dialog>
  );
}
