import './point-status-badge.css';

export function PointStatusBadge({
  state,
}: {
  state: 'unacknowledged' | 'acknowledged' | 'offline';
}) {
  return (
    <span className="point-status-badge" data-status={state} aria-hidden="true">
      {state === 'offline' ? '×' : state === 'acknowledged' ? '✓' : '!'}
    </span>
  );
}
