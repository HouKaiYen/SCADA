import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { sessionQuery } from '@/features/auth';
import { loadCatalog } from '@/features/control-targets';
import { loadEquipmentData } from '@/features/equipment';
import {
  loadButtons,
  loadButtonStates,
  shownOn,
  type VirtualButton,
} from '@/features/virtual-buttons';
import { automationSwitchQuery } from '../api/rule-api';
import { loadSampleRules } from '../api/sample-rules';
import { pressButton, type PressResult } from '../model/virtual-button-run';

/**
 * 【畫面範例】圖控上的虛擬按鍵：本頁專屬的排前面，子系統共用的接在後面。
 * 按下後觸發以它為輸入的連動，並列出每台設備的結果。
 * 沒有控制權的帳號看得到但不能按；訪客不顯示。
 */
export function VirtualButtonBar(place: Place) {
  const { data: session } = useQuery(sessionQuery);
  if (!session || session.visitor) return null;
  return <ButtonBar {...place} canPress={session.canControl} />;
}

type Place = { subsystemId: string; pageId: string };

function ButtonBar({
  subsystemId,
  pageId,
  canPress,
}: Place & { canPress: boolean }) {
  const paused = useQuery(automationSwitchQuery).data?.paused ?? false;
  const [buttons] = useState(loadButtons);
  const [states, setStates] = useState(loadButtonStates);
  const [busy, setBusy] = useState<string>();
  const [result, setResult] = useState<PressResult>();
  const shown = buttons.filter((button) =>
    shownOn(button, subsystemId, pageId),
  );
  if (shown.length === 0) return null;
  const own = shown.filter(({ placement }) => placement.scope === 'page');
  const shared = shown.filter(
    ({ placement }) => placement.scope === 'subsystem',
  );

  async function press(button: VirtualButton) {
    setBusy(button.id);
    const outcome = await pressButton(button, {
      rules: loadSampleRules(),
      buttons,
      catalog: loadCatalog(),
      data: loadEquipmentData(),
      paused,
    });
    setStates(loadButtonStates());
    setResult(outcome);
    setBusy(undefined);
  }

  const render = (button: VirtualButton) => (
    <button
      key={button.id}
      type="button"
      className="virtual-button"
      data-kind={button.kind}
      aria-pressed={button.kind === 'switch' ? !!states[button.id] : undefined}
      disabled={!canPress || busy !== undefined}
      onClick={() => void press(button)}
    >
      {button.kind === 'switch' && (
        <span className="virtual-button__state">
          {states[button.id] ? '開' : '關'}
        </span>
      )}
      {button.name}
    </button>
  );
  const failed = result?.results.filter(({ ok }) => !ok) ?? [];

  return (
    <div className="virtual-buttons" role="group" aria-label="虛擬按鍵">
      {own.length > 0 && (
        <div className="virtual-buttons__row">
          <strong>本頁</strong>
          {own.map(render)}
        </div>
      )}
      {shared.length > 0 && (
        <div className="virtual-buttons__row">
          <strong>共用</strong>
          {shared.map(render)}
        </div>
      )}
      {result && (
        <div className="virtual-buttons__result" role="status">
          <span>
            {result.title}：
            {result.rules.length === 0
              ? '沒有已啟用的連動使用這顆按鍵（或連動全部暫停）。'
              : `觸發 ${result.rules.length} 條連動，${result.results.length - failed.length} 項完成${failed.length ? `，${failed.length} 項失敗` : ''}。`}
          </span>
          {result.results.length > 0 && (
            <details>
              <summary>逐台結果</summary>
              <ul>
                {result.results.map((item, index) => (
                  <li key={index} data-ok={item.ok}>
                    {item.ok ? '✓' : '✕'} {item.device}
                    {item.target && ` ${item.target}`}
                    {item.reason && `：${item.reason}`}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <button type="button" onClick={() => setResult(undefined)}>
            關閉
          </button>
        </div>
      )}
    </div>
  );
}
