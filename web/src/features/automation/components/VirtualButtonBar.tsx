import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { sessionQuery } from '@/features/auth';
import {
  buttonsQuery,
  pressButton,
  shownOn,
  virtualFailure,
  type PressResult,
  type VirtualButton,
} from '@/features/virtual-buttons';
import { Switch, Toast } from '@/shared/ui';

type Place = { subsystemId: string; pageId: string };

/** 開關型按鍵的狀態可能由他人或連動改變，有按鍵時照這個間隔更新 */
const refreshInterval = 3000;
/** 本頁沒有按鍵時只需偶爾確認有沒有新增 */
const idleInterval = 30_000;

/**
 * 圖控上的虛擬按鍵：本頁專屬的排前面，子系統共用的接在後面。
 * 按下由伺服器執行以它為輸入的連動，並列出每台設備的結果。
 * 沒有控制權的帳號看得到但不能按；訪客不顯示。
 */
export function VirtualButtonBar(place: Place) {
  const { data: session } = useQuery(sessionQuery);
  if (!session || session.visitor) return null;
  return <ButtonBar {...place} canControl={session.canControl} />;
}

const titleOf = ({ name, kind, value }: PressResult) =>
  kind === 'switch' ? `「${name}」${value ? '開' : '關'}` : `「${name}」`;

function summaryOf({ outcome, rules, results }: PressResult) {
  if (outcome === 'paused') return '連動全部暫停中，沒有執行。';
  if (outcome === 'noRules')
    return '沒有已啟用的連動使用這顆按鍵，設備不會動作。';
  const failed = results.filter(({ ok }) => !ok).length;
  return `觸發 ${rules.length} 條連動，${results.length - failed} 項完成${failed ? `，${failed} 項失敗` : ''}。`;
}

function ButtonBar({
  subsystemId,
  pageId,
  canControl,
}: Place & { canControl: boolean }) {
  const client = useQueryClient();
  const onPage = (button: VirtualButton) =>
    shownOn(button, subsystemId, pageId);
  const buttons =
    useQuery({
      ...buttonsQuery,
      refetchInterval: ({ state }) =>
        state.data && !state.data.some(onPage) ? idleInterval : refreshInterval,
    }).data ?? [];
  const press = useMutation({
    mutationFn: (button: VirtualButton) => pressButton(button.id),
    onSettled: () =>
      client.invalidateQueries({ queryKey: buttonsQuery.queryKey }),
  });
  const shown = buttons.filter(onPage);
  if (shown.length === 0) return null;
  const own = shown.filter(({ placement }) => placement.scope === 'page');
  const shared = shown.filter(
    ({ placement }) => placement.scope === 'subsystem',
  );
  const result = press.data;
  const failed = !!result?.results.some(({ ok }) => !ok);
  // 送出中不改變外觀，只是不重複送出
  const send = (button: VirtualButton) => {
    if (!press.isPending) press.mutate(button);
  };

  const render = (button: VirtualButton) => {
    const disabled = !canControl || !button.canPress;
    return button.kind === 'switch' ? (
      <span key={button.id} className="virtual-switch">
        {button.name}
        <Switch
          label={button.name}
          on={!!button.state}
          onText="開"
          offText="關"
          disabled={disabled}
          onToggle={() => send(button)}
        />
      </span>
    ) : (
      <button
        key={button.id}
        type="button"
        className="virtual-button"
        disabled={disabled}
        onClick={() => send(button)}
      >
        {button.name}
      </button>
    );
  };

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
      {!shown.some((button) => canControl && button.canPress) && (
        <small>目前帳號只能查看，不能操作</small>
      )}
      {press.isError && (
        <Toast
          key={press.submittedAt}
          tone="error"
          sticky
          title={`「${press.variables.name}」沒有執行`}
          onClose={() => press.reset()}
        >
          <p>{virtualFailure(press.error)}</p>
        </Toast>
      )}
      {result && (
        <Toast
          key={press.submittedAt}
          tone={failed ? 'error' : 'info'}
          sticky={failed}
          title={titleOf(result)}
          onClose={() => press.reset()}
        >
          <p>{summaryOf(result)}</p>
          {result.outcome !== 'executed' && (
            <Link to="/monitoring/schedules?view=rules">到「連動」查看</Link>
          )}
          {result.results.length > 0 && (
            <details open={failed}>
              <summary>逐台結果</summary>
              <ul className="virtual-buttons__results">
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
        </Toast>
      )}
    </div>
  );
}
