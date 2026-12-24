/** 伺服器保存的一個警報開關狀態；從未切換過時沒有來源與時間。 */
export type ArmingState = {
  readonly armed: boolean;
  readonly source?: 'manual' | 'schedule' | 'interlock';
  readonly changedAt?: string;
  /** 已發布且啟用的排程中下一次開關動作 */
  readonly next?: { readonly armed: boolean; readonly at: string };
};

const sourceTexts = { manual: '手動', schedule: '排程', interlock: '連動' };

const timeText = (at: string) =>
  new Date(at).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

const armedText = (armed: boolean) => (armed ? '警報開啟' : '警報關閉');

/** 開關旁的說明：最後變更來源與時間，有排程時加上下次動作。 */
export function armingText(state: ArmingState | undefined): string {
  if (!state) return '尚未取得開關狀態';
  const { source, changedAt, next } = state;
  const last =
    source && changedAt
      ? `最後變更：${sourceTexts[source]} ${timeText(changedAt)}`
      : '尚未變更';
  return next
    ? `${last}・下次：${timeText(next.at)} ${armedText(next.armed)}`
    : last;
}
