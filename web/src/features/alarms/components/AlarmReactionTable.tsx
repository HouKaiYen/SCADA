import type { ReactNode } from 'react';
import type { AlarmLevel } from '@/features/equipment';
import { alarmLevels } from '../model/alarm-rows';
import type {
  AlarmReaction,
  AlarmReactions,
  AlarmSound,
} from '../api/alarm-store';

const sounds: Record<AlarmSound, string> = {
  none: '無',
  once: '響一聲',
  repeat: '持續響到確認',
};

/** 各等級的警報發生時，監控畫面要做什麼。 */
export function AlarmReactionTable({
  reactions,
  onChange,
  onTry,
  disabled,
  children,
}: {
  reactions: AlarmReactions;
  onChange: (reactions: AlarmReactions) => void;
  onTry: (level: AlarmLevel) => void;
  disabled: boolean;
  /** 儲存結果與警告 */
  children: ReactNode;
}) {
  const patch = (level: AlarmLevel, change: Partial<AlarmReaction>) =>
    onChange({ ...reactions, [level]: { ...reactions[level], ...change } });
  return (
    <section className="panel alarm-section" aria-labelledby="alarm-reactions">
      <h2 id="alarm-reactions">發生時的反應</h2>
      <p className="hint">
        依等級決定監控畫面要做什麼。不論如何設定，警報都會列入即時警報與歷史。
      </p>
      <div className="alarm-scroll">
        <table className="alarm-table">
          <thead>
            <tr>
              <th scope="col">等級</th>
              <th scope="col">閃爍與通知</th>
              <th scope="col">聲音</th>
              <th scope="col">自動切到圖控</th>
              <th scope="col">
                <span className="visually-hidden">試播</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {alarmLevels.map((level) => {
              const { popup, sound, jump } = reactions[level];
              return (
                <tr key={level}>
                  <th scope="row">
                    <span className="alarm-badge" data-level={level}>
                      {level}
                    </span>
                  </th>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`${level}警報閃爍與通知`}
                      checked={popup}
                      disabled={disabled}
                      onChange={(event) =>
                        patch(level, { popup: event.currentTarget.checked })
                      }
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`${level}警報聲音`}
                      value={sound}
                      disabled={disabled}
                      onChange={(event) =>
                        patch(level, {
                          sound: event.currentTarget.value as AlarmSound,
                        })
                      }
                    >
                      {Object.entries(sounds).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`${level}警報自動切到圖控`}
                      checked={jump}
                      disabled={disabled}
                      onChange={(event) =>
                        patch(level, { jump: event.currentTarget.checked })
                      }
                    />
                  </td>
                  <td>
                    <button type="button" onClick={() => onTry(level)}>
                      試播
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {children}
    </section>
  );
}
