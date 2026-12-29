import './point-status-badge.css';

const symbols = {
  unacknowledged: '!',
  acknowledged: '✓',
  offline: '×',
  disabled: '–',
} as const;

export function PointStatusBadge({
  state,
}: {
  state: 'unacknowledged' | 'acknowledged' | 'offline' | 'disabled';
}) {
  return (
    <span className="point-status-badge" data-status={state} aria-hidden="true">
      {symbols[state]}
    </span>
  );
}
