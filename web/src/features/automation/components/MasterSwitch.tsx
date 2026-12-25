/** 連動總開關與寫入結果提示。 */
export function MasterSwitch({
  state,
  canToggle,
  busy,
  notice,
  onPause,
}: {
  /** 讀到前 data 為 undefined */
  state: { data?: { paused: boolean }; isError: boolean };
  canToggle: boolean;
  busy: boolean;
  notice: string;
  onPause: (next: boolean) => void;
}) {
  const paused = state.data?.paused ?? false;
  return (
    <div className="automation__master" data-paused={paused || undefined}>
      {!state.data ? (
        <span>連動總開關：{state.isError ? '無法讀取' : '讀取中'}</span>
      ) : canToggle ? (
        <label>
          <input
            type="checkbox"
            role="switch"
            checked={!paused}
            disabled={busy}
            onChange={(event) => onPause(!event.target.checked)}
          />
          連動總開關：{paused ? '全部暫停' : '運作中'}
        </label>
      ) : (
        <span>連動總開關：{paused ? '全部暫停' : '運作中'}</span>
      )}
      {paused && (
        <small>暫停期間所有規則都不執行，恢復後依當下狀態判斷，不補做。</small>
      )}
      <output aria-live="polite">{notice}</output>
    </div>
  );
}
