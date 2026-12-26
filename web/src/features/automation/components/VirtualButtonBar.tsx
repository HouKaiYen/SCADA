import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import {
  buttonsQuery,
  pressButton,
  shownOn,
  virtualFailure,
  type PressResult,
  type VirtualButton,
} from '@/features/virtual-buttons';
import { Switch } from '@/shared/ui';

type Place = { subsystemId: string; pageId: string };

const refreshInterval = 3000;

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
  if (outcome === 'noRules') return '沒有已啟用的連動使用這顆按鍵。';
  const failed = results.filter(({ ok }) => !ok).length;
  return `觸發 ${rules.length} 條連動，${results.length - failed} 項完成${failed ? `，${failed} 項失敗` : ''}。`;
}

function ButtonBar({
  subsystemId,
  pageId,
  canControl,
}: Place & { canControl: boolean }) {
  const client = useQueryClient();
  const buttons =
    useQuery({ ...buttonsQuery, refetchInterval: refreshInterval }).data ?? [];
  const press = useMutation({
    mutationFn: (button: VirtualButton) => pressButton(button.id),
    onSettled: () =>
      client.invalidateQueries({ queryKey: buttonsQuery.queryKey }),
  });
  const shown = buttons.filter((button) =>
    shownOn(button, subsystemId, pageId),
  );
  if (shown.length === 0) return null;
  const own = shown.filter(({ placement }) => placement.scope === 'page');
  const shared = shown.filter(
    ({ placement }) => placement.scope === 'subsystem',
  );
  const result = press.data;

  const render = (button: VirtualButton) => {
    const disabled = !canControl || !button.canPress || press.isPending;
    return button.kind === 'switch' ? (
      <span key={button.id} className="virtual-switch">
        {button.name}
        <Switch
          label={button.name}
          on={!!button.state}
          onText="開"
          offText="關"
          disabled={disabled}
          onToggle={() => press.mutate(button)}
        />
      </span>
    ) : (
      <button
        key={button.id}
        type="button"
        className="virtual-button"
        disabled={disabled}
        onClick={() => press.mutate(button)}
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
        <p role="alert">
          「{press.variables.name}」沒有執行：{virtualFailure(press.error)}
        </p>
      )}
      {result && (
        <div className="virtual-buttons__result" role="status">
          <span>
            {titleOf(result)}：{summaryOf(result)}
          </span>
          {result.results.length > 0 && (
            <details open={result.results.some((item) => !item.ok)}>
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
          <button type="button" onClick={() => press.reset()}>
            關閉
          </button>
        </div>
      )}
    </div>
  );
}
