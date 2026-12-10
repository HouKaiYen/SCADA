import type { ReactNode } from 'react';
import './equipment-icon.css';

const blades = (
  <>
    <path d="M24 20c-7-2-8-10-3-11 6-1 7 5 5 10M28 24c3-7 10-7 11-2 1 6-5 7-10 5M24 28c7 3 7 10 2 11-6 1-7-5-5-10M20 24c-3 7-10 7-11 2-1-6 5-7 10-5" />
    <circle cx="24" cy="24" r="4" />
  </>
);

const equipment = {
  generator: (
    <>
      <rect x="6" y="11" width="36" height="27" rx="4" />
      <path d="M11 38v4m26-4v4m-24-26h7m-7 6h7m-7 6h7" />
      <circle cx="31" cy="24" r="6" />
      <path className="equipment-icon__rotor" d="M27 24h8m-4-4v8" />
      <path
        className="equipment-icon__running-indicator"
        d="M30 8c0-2 2-2 2-4m5 4c0-2 2-2 2-4"
      />
    </>
  ),
  elevator: (
    <>
      <rect x="5" y="10" width="23" height="31" rx="3" />
      <path d="M16.5 11v29" />
      <path
        className="equipment-icon__direction-up"
        d="M37 34V14m-5 5 5-5 5 5"
      />
      <path
        className="equipment-icon__direction-down"
        d="M37 14v20m-5-5 5 5 5-5"
      />
      <path className="equipment-icon__direction-stop" d="M34 21v6m6-6v6" />
    </>
  ),
  elevatorUp: (
    <>
      <rect x="5" y="10" width="23" height="31" rx="3" />
      <path d="M16.5 11v29" />
      <path
        className="equipment-icon__arrow equipment-icon__arrow-up"
        d="M37 34V14m-5 5 5-5 5 5"
      />
    </>
  ),
  elevatorDown: (
    <>
      <rect x="5" y="10" width="23" height="31" rx="3" />
      <path d="M16.5 11v29" />
      <path
        className="equipment-icon__arrow equipment-icon__arrow-down"
        d="M37 14v20m-5-5 5 5 5-5"
      />
    </>
  ),
  oilLevel: (
    <>
      <path d="M8 10v28h32V10M12 17h4m-4 8h4m-4 8h4M9 33h30" />
      <path d="M28 10c-2 4-6 8-6 12a6 6 0 0 0 12 0c0-4-4-8-6-12z" />
    </>
  ),
  acknowledged: (
    <>
      <rect x="9" y="9" width="30" height="33" rx="4" />
      <path d="M18 6h12v7H18zM16 26l5 5 11-11" />
    </>
  ),
  power: <path d="M27 5 10 27h12l-1 16 17-22H26z" />,
  water: (
    <path d="M24 5c-3 8-14 17-14 25a14 14 0 0 0 28 0C38 22 27 13 24 5zM16 30a8 8 0 0 0 8 8" />
  ),
  property: (
    <path d="M7 41V16h12V7h22v34H7zm15-25h4m6 0h4m-14 7h4m6 0h4m-14 7h4m6 0h4M12 22h3m-3 7h3" />
  ),
  alarmHorn: (
    <>
      <path d="M6 18h8l12-8v28l-12-8H6zM12 30l3 10h6l-3-7" />
      <path
        className="equipment-icon__sound-waves"
        d="M32 19a7 7 0 0 1 0 10m4-15a14 14 0 0 1 0 20m4-25a21 21 0 0 1 0 30"
      />
    </>
  ),
  voltage: (
    <>
      <rect x="6" y="8" width="36" height="30" rx="5" />
      <path d="m17 17 7 12 7-12M15 38v4m18-4v4" />
    </>
  ),
  carbonMonoxide: (
    <>
      <rect x="5" y="8" width="38" height="32" rx="7" />
      <path d="M20 19a5 5 0 0 0-8 4v2a5 5 0 0 0 8 4" />
      <rect x="25" y="17" width="10" height="14" rx="5" />
    </>
  ),
  gasLeak: (
    <>
      <path d="M13 19h22a5 5 0 0 1 5 5v2a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5v-2a5 5 0 0 1 5-5zM6 22H3m42 6h-3M18 19v-5h12v5m-11 12v5m5-5v8m5-8v5" />
      <circle cx="24" cy="25" r="2" fill="currentColor" />
    </>
  ),
  door: (
    <>
      <path d="M10 41V7h27v34M17 41V12l16 4v21z" />
      <circle cx="28" cy="26" r="1.5" fill="currentColor" />
    </>
  ),
  doorClosed: (
    <>
      <path d="M10 41V7h27v34zM15 12h17v24H15z" />
      <circle cx="27" cy="24" r="1.5" fill="currentColor" />
    </>
  ),
  sos: (
    <>
      <circle cx="24" cy="24" r="18" />
      <path d="M24 13v13" />
      <circle cx="24" cy="32" r="2" fill="currentColor" />
    </>
  ),
  intercom: (
    <>
      <rect x="11" y="5" width="26" height="38" rx="4" />
      <path d="M17 13h14m-14 5h14m-14 5h14" />
      <circle cx="24" cy="33" r="4" />
    </>
  ),
  pushButton: (
    <>
      <rect x="7" y="7" width="34" height="34" rx="5" />
      <circle cx="24" cy="24" r="10" />
      <circle cx="24" cy="24" r="5" />
    </>
  ),
  window: (
    <>
      <rect x="7" y="8" width="34" height="32" rx="2" />
      <path d="M24 8v32M7 24h34" />
    </>
  ),
  windowOpen: (
    <>
      <rect x="7" y="8" width="34" height="32" rx="2" />
      <path d="M10 10l22 7v14l-22 7zM10 24h22M25 15v18" />
    </>
  ),
  shutter: (
    <>
      <path d="M7 41V8h34v33M12 14h24v23H12zM12 20h24m-24 6h24m-24 6h24" />
    </>
  ),
  shutterOpen: (
    <>
      <path d="M7 41V8h34v33M12 14h24v9H12zm0 4h24M12 23v18m24-18v18" />
    </>
  ),
  acSwitch: (
    <>
      <rect x="6" y="8" width="36" height="30" rx="5" />
      <path d="M32 20h4m-4 6h4" />
      <path
        className="equipment-icon__snowflake"
        d="M20 14v18m-7-4 14-10m-14 0 14 10"
      />
      <path
        className="equipment-icon__airflow"
        d="M13 41c0 2-2 3-2 5m13-5c0 2-2 3-2 5m13-5c0 2-2 3-2 5"
      />
    </>
  ),
  tankHatch: (
    <>
      <ellipse cx="24" cy="12" rx="14" ry="5" />
      <path d="M10 12v22c0 7 28 7 28 0V12M19 11V7h10v4M15 27q4-3 9 0t9 0" />
    </>
  ),
  ladderHatch: (
    <>
      <path d="M7 14h34M13 14l6-8h17M17 17v25m14-25v25M17 24h14m-14 7h14m-14 7h14" />
    </>
  ),
  infrared: (
    <>
      <rect x="6" y="15" width="12" height="18" rx="3" />
      <path d="M24 19a8 8 0 0 1 0 10m6-15a15 15 0 0 1 0 20m6-25a22 22 0 0 1 0 30" />
    </>
  ),
  glassBreak: (
    <>
      <rect x="5" y="8" width="26" height="32" rx="2" />
      <path d="M19 8l-4 9 6 5-5 8 3 10M15 17l-10 3m16 2 10-4m-15 12-11 4" />
      <path d="M36 19a7 7 0 0 1 0 10m5-15a14 14 0 0 1 0 20" />
    </>
  ),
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
  waterLeak: (
    <>
      <path d="M7 9h34v9H28m-8 0H7zM24 20c-3 5-8 10-8 15a8 8 0 0 0 16 0c0-5-5-10-8-15z" />
      <path d="M20 35a4 4 0 0 0 4 4" />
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
  temperature: (
    <>
      <path d="M19 29V10a5 5 0 0 1 10 0v19a9 9 0 1 1-10 0z" />
      <path d="M24 15v18M33 12h5m-5 6h5m-5 6h5" />
      <circle cx="24" cy="36" r="3" fill="currentColor" />
    </>
  ),
  filter: (
    <>
      <rect x="15" y="7" width="18" height="34" rx="2" />
      <path d="m15 12 18 6-18 6 18 6-18 6" />
      <path d="M3 24h8m-3-3 3 3-3 3m26-3h8m-3-3 3 3-3 3" />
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
      <path d="M13 14h22v16H13zM15 35h4m10 0h4M25 17l-5 6h4l-1 5 5-7h-4z" />
    </>
  ),
  waterMeter: (
    <>
      <rect x="7" y="7" width="34" height="34" rx="5" />
      <path d="M13 14h22v16H13zM15 35h4m10 0h4M24 17c-2 3-4 5-4 7a4 4 0 0 0 8 0c0-2-2-4-4-7z" />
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
