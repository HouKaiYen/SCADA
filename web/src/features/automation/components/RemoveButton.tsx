export function RemoveButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="rule-remove"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      ✕
    </button>
  );
}
