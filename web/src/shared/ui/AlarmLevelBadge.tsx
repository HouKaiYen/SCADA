import './alarm-level-badge.css';

/** 全站共用的警報級別標籤：圖示、文字與顏色表達級別。 */
export function AlarmLevelBadge({
  level,
  text,
}: {
  /** 沒有級別時顯示未分級 */
  level?: '重大' | '一般' | '提示' | null;
  /** 取代級別文字，例如警報則數 */
  text?: string;
}) {
  return (
    <span className="alarm-badge" data-level={level ?? undefined}>
      <span aria-hidden="true">⚠ </span>
      {text ?? level ?? '未分級'}
    </span>
  );
}
