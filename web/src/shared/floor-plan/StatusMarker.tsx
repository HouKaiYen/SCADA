import type { ComponentProps } from 'react';
import type { AlarmAcknowledgement, IconKind, IconState } from './types';
import type { MarkerBadge } from './device-status';
import {
  EquipmentIcon,
  isEquipmentAlarmState,
  PointStatusBadge,
} from '@/shared/ui';
import './status-marker.css';

export function MarkerBadgeView({ badge }: { badge: MarkerBadge }) {
  if (!badge) return null;
  if (badge.type === 'count')
    return (
      <span
        className="point-status-badge"
        data-status={badge.tone}
        aria-hidden="true"
      >
        {badge.value}
      </span>
    );
  return <PointStatusBadge state={badge.type} />;
}

export type StatusMarkerProps = {
  kind: IconKind;
  state: IconState;
  frame?: AlarmAcknowledgement;
  badge?: MarkerBadge;
  disarmed?: boolean;
  className?: string;
};

/** 圖例與清單使用的靜態標記：設備圖示加上警報框與狀態記號。 */
export function StatusMarker({
  kind,
  state,
  frame,
  badge = null,
  disarmed,
  className,
}: StatusMarkerProps) {
  return (
    <span
      className={className ? `status-marker ${className}` : 'status-marker'}
      data-point-alarm={frame}
      data-disarmed={disarmed || undefined}
    >
      <EquipmentIcon kind={kind} state={state} />
      <MarkerBadgeView badge={badge} />
    </span>
  );
}

/** 依圖示狀態推定警報框與記號，供只有單一圖示的圖例使用。 */
export function iconMarker(
  icon: Required<ComponentProps<typeof EquipmentIcon>>,
  {
    alarm,
    acknowledgement = 'unacknowledged',
    disabled,
    offline = icon.state === 'offline',
  }: {
    alarm?: boolean;
    acknowledgement?: AlarmAcknowledgement;
    offline?: boolean;
    disabled?: boolean;
  } = {},
): StatusMarkerProps {
  const isAlarm = alarm ?? isEquipmentAlarmState(icon.state);
  const frame = isAlarm ? acknowledgement : undefined;
  const badge: MarkerBadge = frame
    ? { type: frame }
    : disabled
      ? { type: 'disabled' }
      : offline
        ? { type: 'offline' }
        : null;
  return { ...icon, frame, badge };
}
