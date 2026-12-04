import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import {
  EquipmentIcon,
  isEquipmentAlarmState,
} from '../../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../../shared/ui/PointStatusBadge';
import './floor-plan-preview.css';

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

export type FloorPlanPoint = Required<ComponentProps<typeof EquipmentIcon>> & {
  id: string;
  label: string;
  room: string;
  status: string;
  reading?: string;
  measurements?: readonly { label: string; value: string }[];
  position?: number;
  verticalPosition?: number;
  alarm?: boolean;
  control?: ReactNode;
};

export function FloorPlanIconPreview({
  points = floorPoints,
  title = '平面圖標記預覽',
  isGallery = true,
  background,
}: {
  points?: readonly FloorPlanPoint[];
  title?: string;
  isGallery?: boolean;
  background?: string;
}) {
  const detailPrefix = useId();
  const floorPlan = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [pinned, setPinned] = useState(() => new Set<string>());
  const [acknowledged, setAcknowledged] = useState(
    () => new Set(isGallery ? ['WL-01'] : []),
  );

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
    <section
      className="panel wide"
      id={isGallery ? 'floor-point-preview' : undefined}
    >
      {!background && <h2>{title}</h2>}
      {!background && (
        <p>點選設備可同時開啟多張卡片。點空白處或按 Esc 可全部收起。</p>
      )}
      <div
        className={background ? 'floor-plan floor-plan--image' : 'floor-plan'}
        ref={floorPlan}
      >
        {background && (
          <img
            src={background}
            alt="3–12 樓平面圖"
            width={1515}
            height={1080}
          />
        )}
        {points.map((point) => {
          const { id, kind, state, label, room, status } = point;
          const isOpen = pinned.has(id) || hovered === id || focused === id;
          const isAlarm = point.alarm ?? isEquipmentAlarmState(state);
          const isAcknowledged = isAlarm && acknowledged.has(id);
          const alarmState = isAcknowledged ? 'acknowledged' : 'unacknowledged';
          return (
            <div
              className={
                background ? 'floor-plan__placement' : 'floor-plan__room'
              }
              style={
                background
                  ? {
                      left: `${point.position ?? 50}%`,
                      top: `${point.verticalPosition ?? 49}%`,
                    }
                  : undefined
              }
              key={id}
            >
              {!background && (
                <span className="floor-plan__room-name">{room}</span>
              )}
              <div
                className="floor-marker"
                style={
                  background || point.position === undefined
                    ? undefined
                    : { left: `${point.position - 50}%` }
                }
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
                  aria-controls={`${detailPrefix}-${id}`}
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
                  id={`${detailPrefix}-${id}`}
                  aria-hidden={!isOpen}
                >
                  <strong>{label}</strong>
                  <span className="floor-marker__status">{status}</span>
                  {point.reading && (
                    <span aria-live={point.control ? 'polite' : undefined}>
                      {point.reading}
                    </span>
                  )}
                  {!!point.measurements?.length && (
                    <dl className="floor-marker__measurements">
                      {point.measurements.map(({ label, value }) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <small>
                    {id} · {room}
                  </small>
                  {point.control}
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
