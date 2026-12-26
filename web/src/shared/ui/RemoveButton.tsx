import './icon-buttons.css';

/** 全站共用的移除鈕，移除清單或表格中的一項。 */
export function RemoveButton({
  label,
  onClick,
  disabled,
}: {
  /** 無障礙名稱與提示，需指明移除對象 */
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="remove-button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      ✕
    </button>
  );
}
