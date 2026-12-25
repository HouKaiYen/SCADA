import './equipment-icon.css';
import { equipment } from './equipment-icon-shapes';

type EquipmentKind = keyof typeof equipment;
type EquipmentState =
  | 'running'
  | 'stopped'
  | 'going-up'
  | 'going-down'
  | 'acknowledged'
  | 'on'
  | 'off'
  | 'fault'
  | 'sounding'
  | 'offline'
  | 'normal'
  | 'ats-normal'
  | 'ats-backup'
  | 'ats-no-feedback'
  | 'ats-dual-feedback'
  | 'water-high'
  | 'water-normal'
  | 'water-low'
  | 'flood-detected';

export function isEquipmentAlarmState(state: EquipmentState) {
  return (
    state === 'fault' ||
    state === 'sounding' ||
    state === 'water-high' ||
    state === 'water-low' ||
    state === 'flood-detected'
  );
}

export function EquipmentIcon({
  kind,
  state,
}: {
  kind: EquipmentKind;
  state?: EquipmentState;
}) {
  return (
    <svg
      className="equipment-icon"
      data-state={state}
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      {equipment[kind]}
    </svg>
  );
}
