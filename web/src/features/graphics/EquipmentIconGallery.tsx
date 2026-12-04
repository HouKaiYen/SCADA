import {
  EquipmentIcon,
  isEquipmentAlarmState,
} from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';
import type { ComponentProps } from 'react';
import { useEffect, useRef, useState } from 'react';
import { LightingCircuitPreview } from './LightingCircuitPreview';
import { CameraCoveragePreview } from './CameraCoveragePreview';
import { ScadaIconCatalog } from './ScadaIconCatalog';
import { AtsIconPreview } from './AtsIconPreview';

type IconSample = ComponentProps<typeof EquipmentIcon> & { label: string };

const additionalGroups: { name: string; samples: IconSample[] }[] = [
  {
    name: '空調與通風',
    samples: [
      { kind: 'acSwitch', state: 'on', label: '空調開關開啟' },
      { kind: 'acSwitch', state: 'off', label: '空調開關關閉' },
    ],
  },
  {
    name: '給排水',
    samples: [{ kind: 'valve', state: 'stopped', label: '閥門' }],
  },
  {
    name: '照明',
    samples: [
      { kind: 'light', state: 'on', label: '燈光開啟' },
      { kind: 'light', state: 'off', label: '燈光關閉' },
      { kind: 'switch', state: 'on', label: '開關開啟' },
      { kind: 'switch', state: 'off', label: '開關關閉' },
      { kind: 'pointLight', state: 'on', label: '點光開啟' },
      { kind: 'pointLight', state: 'off', label: '點光關閉' },
      { kind: 'areaLight', state: 'on', label: '區域照明開啟' },
      { kind: 'areaLight', state: 'off', label: '區域照明關閉' },
    ],
  },
  {
    name: '電力',
    samples: [
      { kind: 'breaker', state: 'on', label: '斷路器合閘' },
      { kind: 'breaker', state: 'off', label: '斷路器分閘' },
      { kind: 'meter', state: 'stopped', label: '電表' },
    ],
  },
  {
    name: '門位與出入口',
    samples: [{ kind: 'shutter', state: 'stopped', label: '捲門' }],
  },
];

const floorPoints = [
  {
    kind: 'door',
    state: 'stopped',
    id: 'DOOR-01',
    label: '大門',
    room: '入口',
    status: '關閉',
  },
  {
    kind: 'sos',
    state: 'fault',
    id: 'IC-01',
    label: '對講機',
    room: '梯廳',
    status: '緊急求救',
  },
  {
    kind: 'tankHatch',
    state: 'stopped',
    id: 'TK-01',
    label: '水箱蓋',
    room: '設備間',
    status: '開啟',
  },
  {
    kind: 'infrared',
    state: 'offline',
    id: 'PIR-01',
    label: '紅外線',
    room: '走廊',
    status: '離線',
  },
  {
    kind: 'voltage',
    state: 'normal',
    id: 'V-01',
    label: '電壓',
    room: '配電室',
    status: '正常',
    reading: '220 V',
  },
  {
    kind: 'carbonMonoxide',
    state: 'fault',
    id: 'CO-01',
    label: '一氧化碳',
    room: '停車區',
    status: '一氧化碳警報',
  },
  {
    kind: 'gasLeak',
    state: 'fault',
    id: 'GAS-01',
    label: '瓦斯偵測器',
    room: '廚房',
    status: '瓦斯外洩警報',
  },
  {
    kind: 'waterLeak',
    state: 'fault',
    id: 'WL-01',
    label: '漏水感知器',
    room: '管道間',
    status: '漏水警報',
  },
  {
    kind: 'alarmHorn',
    state: 'sounding',
    id: 'HORN-01',
    label: '警報喇叭',
    room: '警衛室',
    status: '鳴響中',
  },
  {
    kind: 'flood',
    state: 'flood-detected',
    id: 'FL-01',
    label: '淹水感知器',
    room: '地下室',
    status: '淹水警報',
  },
  {
    kind: 'acSwitch',
    state: 'fault',
    id: 'AC-01',
    label: '空調設備',
    room: '機房',
    status: '空調故障警報',
  },
] as const;

function FloorPlanIconPreview() {
  const floorPlan = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [pinned, setPinned] = useState(() => new Set<string>());
  const [acknowledged, setAcknowledged] = useState(() => new Set(['WL-01']));

  function keepOpen(id: string) {
    setPinned((current) =>
      current.has(id) ? current : new Set([...current, id]),
    );
  }

  useEffect(() => {
    function closeCards() {
      setPinned((current) => (current.size ? new Set<string>() : current));
      setHovered(undefined);
      setFocused(undefined);
    }

    function dismissOutside(event: PointerEvent) {
      const marker =
        event.target instanceof Element
          ? event.target.closest('.floor-marker')
          : null;
      if (!marker || !floorPlan.current?.contains(marker)) closeCards();
    }

    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        document.activeElement
          ?.closest('.floor-marker__detail')
          ?.parentElement?.querySelector<HTMLButtonElement>(
            '.floor-marker__button',
          )
          ?.focus();
        closeCards();
      }
    }
    window.addEventListener('pointerdown', dismissOutside);
    window.addEventListener('keydown', dismiss);
    return () => {
      window.removeEventListener('pointerdown', dismissOutside);
      window.removeEventListener('keydown', dismiss);
    };
  }, []);

  return (
    <section className="panel wide" id="floor-point-preview">
      <h2>平面圖標記預覽</h2>
      <p>點選設備可同時開啟多張卡片。點空白處或按 Esc 可全部收起。</p>
      <div className="floor-plan" ref={floorPlan}>
        {floorPoints.map((point) => {
          const { id, kind, state, label, room, status } = point;
          const isOpen = pinned.has(id) || hovered === id || focused === id;
          const isAlarm = isEquipmentAlarmState(state);
          const isAcknowledged = isAlarm && acknowledged.has(id);
          const alarmState = isAcknowledged ? 'acknowledged' : 'unacknowledged';
          return (
            <div className="floor-plan__room" key={id}>
              <span className="floor-plan__room-name">{room}</span>
              <div
                className="floor-marker"
                data-state={isAlarm ? 'fault' : state}
                data-open={isOpen}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) {
                    setFocused((current) =>
                      current === id ? undefined : current,
                    );
                  }
                }}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setHovered(id);
                }}
                onPointerLeave={() =>
                  setHovered((current) =>
                    current === id ? undefined : current,
                  )
                }
              >
                <button
                  type="button"
                  className="floor-marker__button"
                  aria-label={`${label}，${status}${isAcknowledged ? '，已確認' : ''}`}
                  aria-expanded={isOpen}
                  aria-controls={`floor-detail-${id}`}
                  data-point-alarm={isAlarm ? alarmState : undefined}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(':focus-visible'))
                      setFocused(id);
                  }}
                  onClick={() => {
                    keepOpen(id);
                    setHovered(undefined);
                    setFocused(undefined);
                  }}
                >
                  <EquipmentIcon kind={kind} state={state} />
                  {(isAlarm || state === 'offline') && (
                    <PointStatusBadge
                      state={isAlarm ? alarmState : 'offline'}
                    />
                  )}
                </button>
                <div
                  className="floor-marker__detail"
                  id={`floor-detail-${id}`}
                  aria-hidden={!isOpen}
                >
                  <strong>{label}</strong>
                  <span className="floor-marker__status">{status}</span>
                  {'reading' in point && <span>{point.reading}</span>}
                  <small>
                    {id} · {room}
                  </small>
                  {isAlarm && (
                    <button
                      type="button"
                      aria-disabled={isAcknowledged}
                      onClick={() => {
                        if (isAcknowledged) return;
                        keepOpen(id);
                        setAcknowledged((current) => new Set([...current, id]));
                      }}
                    >
                      {isAcknowledged ? '已確認' : '示範確認警報'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function EquipmentIconGallery() {
  return (
    <div className="overview">
      <ScadaIconCatalog />
      <LightingCircuitPreview />
      <CameraCoveragePreview />
      <FloorPlanIconPreview />
      <h2 className="wide">補充設備圖例</h2>
      <AtsIconPreview />
      {additionalGroups.map(({ name, samples }) => (
        <section className="panel" key={name}>
          <h2>{name}</h2>
          <ul className="icon-samples">
            {samples.map(({ label, ...icon }) => (
              <li key={label}>
                <EquipmentIcon {...icon} />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
