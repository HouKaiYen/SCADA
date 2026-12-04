import type { ReactNode } from 'react';
import './equipment-icon.css';

const blades = (
  <>
    <path d="M24 20c-7-2-8-10-3-11 6-1 7 5 5 10M28 24c3-7 10-7 11-2 1 6-5 7-10 5M24 28c7 3 7 10 2 11-6 1-7-5-5-10M20 24c-3 7-10 7-11 2-1-6 5-7 10-5" />
    <circle cx="24" cy="24" r="4" />
  </>
);

const equipment = {
  waterLevel: (
    <>
      <path d="M8 9v29h32V9M12 15h5m-5 9h5m-5 9h5" />
      <path
        className="equipment-icon__water-high"
        d="M20 15q4-3 8 0t8 0m-8-7v4m-3-1 3-3 3 3"
      />
      <path className="equipment-icon__water-normal" d="M20 24q4-3 8 0t8 0" />
      <path
        className="equipment-icon__water-low"
        d="M20 33q4-3 8 0t8 0m-8-9v5m-3-3 3 3 3-3"
      />
    </>
  ),
  flood: (
    <>
      <rect x="14" y="9" width="20" height="13" rx="3" />
      <path d="M19 22v5m10-5v5M8 38h32" />
      <path
        className="equipment-icon__flood-water"
        d="M6 31q3-4 6 0t6 0 6 0 6 0 6 0 6 0"
      />
    </>
  ),
  pointLight: (
    <>
      <circle cx="24" cy="24" r="5" className="equipment-icon__light-fill" />
      <path
        className="equipment-icon__rays"
        d="M24 6v7m0 22v7M6 24h7m22 0h7M11 11l5 5m16 16 5 5m0-26-5 5M16 32l-5 5"
      />
    </>
  ),
  areaLight: (
    <>
      <path className="equipment-icon__light-fill" d="M9 12h24l6 11-7 14H9z" />
      <path d="M16 21h16m-16 7h11" />
    </>
  ),
  ats: (
    <>
      <circle cx="11" cy="13" r="3" />
      <circle cx="37" cy="13" r="3" />
      <circle cx="24" cy="34" r="3" />
      <path d="M11 6v4m26-4v4M24 37v6" />
      <path className="equipment-icon__ats-normal" d="M22 32 13 16" />
      <path className="equipment-icon__ats-backup" d="m26 32 9-16" />
      <path className="equipment-icon__ats-dual" d="M24 11v7m0 4v1" />
    </>
  ),
  normal: (
    <>
      <circle cx="24" cy="24" r="16" />
      <path d="m16 24 5 5 11-11" />
    </>
  ),
  fan: (
    <>
      <circle cx="24" cy="24" r="18" />
      <g className="equipment-icon__rotor">{blades}</g>
    </>
  ),
  pump: (
    <>
      <path d="M4 29h7m24-12h8V9H25M15 38l-4 5h25l-4-5" />
      <circle cx="24" cy="25" r="14" />
      <g className="equipment-icon__rotor">
        <path d="M24 18v14m-6-4 12-6m-12 0 12 6" />
        <circle cx="24" cy="25" r="3" fill="white" />
      </g>
    </>
  ),
  light: (
    <>
      <path d="M18 32c0-4-6-6-6-14a12 12 0 0 1 24 0c0 8-6 10-6 14M18 32h12v5H18zM21 42h6" />
      <path
        className="equipment-icon__rays"
        d="M4 18h4m32 0h4M8 7l3 3m26 0 3-3"
      />
    </>
  ),
  valve: (
    <>
      <path d="M4 25h6m28 0h6M10 16l28 18V16L10 34zM24 25V10m-7 0h14" />
    </>
  ),
  switch: (
    <>
      <rect x="7" y="13" width="34" height="22" rx="11" />
      <circle cx="18" cy="24" r="6" className="equipment-icon__knob" />
    </>
  ),
  breaker: (
    <>
      <rect x="8" y="5" width="32" height="38" rx="4" />
      <circle cx="24" cy="14" r="2" />
      <circle cx="24" cy="34" r="2" />
      <path className="equipment-icon__closed" d="M24 17v14" />
      <path className="equipment-icon__open" d="m24 31 9-12" />
    </>
  ),
  meter: (
    <>
      <rect x="7" y="7" width="34" height="34" rx="5" />
      <path d="M13 16h22v12H13zM15 34h4m10 0h4m-12-9 4-6h-4l4 6" />
    </>
  ),
  camera: (
    <>
      <path d="M6 13h28v16H6zM34 19l8-5v14l-8-5M16 29v7h-6m2 5h18" />
      <circle cx="19" cy="21" r="3" />
    </>
  ),
  fault: (
    <>
      <path d="M22 8a2.3 2.3 0 0 1 4 0l17 29a2.3 2.3 0 0 1-2 3H7a2.3 2.3 0 0 1-2-3zM24 18v10" />
      <circle cx="24" cy="33" r="1" fill="currentColor" />
    </>
  ),
  offline: (
    <>
      <path d="m8 8 32 32M6 18a29 29 0 0 1 8-5m8-2a29 29 0 0 1 20 7M12 24a20 20 0 0 1 10-4m8 1a20 20 0 0 1 6 3M18 30a11 11 0 0 1 10-1" />
      <circle cx="24" cy="37" r="2" fill="currentColor" />
    </>
  ),
} satisfies Record<string, ReactNode>;

type EquipmentKind = keyof typeof equipment;
type EquipmentState =
  | 'running'
  | 'stopped'
  | 'on'
  | 'off'
  | 'fault'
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

export function EquipmentIcon({
  kind,
  state,
}: {
  kind: EquipmentKind;
  state: EquipmentState;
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
