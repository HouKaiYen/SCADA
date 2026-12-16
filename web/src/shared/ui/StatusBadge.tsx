import './status-badge.css';

/** 連線或設備的整體狀態。 */
export type BadgeStatus = 'online' | 'partial' | 'offline' | 'noData';

const statusLabels: Record<BadgeStatus, { icon: string; text: string }> = {
  online: { icon: '●', text: '正常' },
  partial: { icon: '◐', text: '部分中斷' },
  offline: { icon: '✕', text: '中斷' },
  noData: { icon: '○', text: '無資料' },
};

export function StatusBadge({ status }: { status: BadgeStatus }) {
  const label = statusLabels[status];
  return (
    <span className="status-badge" data-status={status}>
      <span aria-hidden="true">{label.icon} </span>
      {label.text}
    </span>
  );
}
