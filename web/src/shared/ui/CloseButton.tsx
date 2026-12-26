import './icon-buttons.css';

/** 全站共用的關閉鈕，收起通知或側欄，不影響資料。 */
export function CloseButton({
  label,
  onClick,
}: {
  /** 無障礙名稱與提示，需指明關閉對象 */
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="close-button"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      ✕
    </button>
  );
}
