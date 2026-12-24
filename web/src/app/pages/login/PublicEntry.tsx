import { useState } from 'react';
import { AlarmFlash, AlarmToast, AlarmToasts } from '@/features/alarms';
import { subsystems } from '@/features/subsystems';
import { loadPublicView } from '../setup/PublicViewSection';
import './public-entry.css';

type SampleAlarm = { readonly name: string; readonly at: string };

/** 使用者正在輸入帳號密碼時不自動切換畫面，只顯示通知。 */
const isTyping = () =>
  ['username', 'password'].some(
    (id) => !!document.querySelector<HTMLInputElement>(`#${id}`)?.value,
  );

/**
 * 【畫面範例】登入頁的免登入查看入口：一個按鈕進入監控總覽，再選開放的子系統；有警報時閃爍並在右下角通知，可自動跳到圖控。
 * 正式版的子系統與警報由伺服器提供，外部連線不會出現這一區。
 */
export function PublicEntry() {
  const open = subsystems.filter(({ id }) =>
    loadPublicView().subsystems.includes(id),
  );
  const [autoJump, setAutoJump] = useState(true);
  const [alarm, setAlarm] = useState<SampleAlarm>();
  const [showing, setShowing] = useState(false);
  const [message, setMessage] = useState('');

  if (open.length === 0) return null;

  const jump = (name: string) =>
    setMessage(`範例：正式版會切到「${name}」發生警報的圖控。`);

  function trial() {
    setAlarm({
      name: open[0].name,
      at: new Date().toLocaleTimeString('zh-TW', { hour12: false }),
    });
    if (autoJump && !isTyping()) jump(open[0].name);
    else setMessage('');
    setShowing(true);
  }

  return (
    <section className="public-entry" aria-label="免登入查看">
      <button
        type="button"
        className="public-entry__enter"
        onClick={() =>
          setMessage('範例：正式版會直接進入監控總覽，再選子系統。')
        }
      >
        免登入查看
        {alarm && (
          <span className="alarm-badge" data-level="重大">
            警報 1
          </span>
        )}
      </button>
      <label>
        <input
          type="checkbox"
          checked={autoJump}
          onChange={(event) => setAutoJump(event.target.checked)}
        />
        有警報時自動跳到圖控
      </label>
      <button type="button" className="public-entry__trial" onClick={trial}>
        試播警報（範例）
      </button>
      {message && <p role="status">{message}</p>}
      {alarm && showing && (
        <>
          <AlarmFlash level="重大" />
          <AlarmToasts>
            <AlarmToast
              level="重大"
              label="警報發生（試播）"
              title={`${alarm.name}設備異常`}
              onOpen={() => {
                setShowing(false);
                jump(alarm.name);
              }}
              onClose={() => setShowing(false)}
            >
              <span>{alarm.at}・確認警報需要登入</span>
            </AlarmToast>
          </AlarmToasts>
        </>
      )}
    </section>
  );
}
