import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { EquipmentIcon } from '@/shared/ui';
import { MarkerBadgeView } from './StatusMarker';
import { DeviceCard } from './DeviceCard';
import { summarizeDevice } from './device-status';
import { defaultMarkerBaseSize, markerSize } from './marker-scale';
import type { MarkerPosition } from './marker-position';
import type { FloorDevice, FloorPoint } from './types';
import { useMarkerDrag } from './use-marker-drag';
import './status-marker.css';
import './floor-plan.css';

export type FloorPlanImage = {
  src: string;
  width: number;
  height: number;
  alt: string;
};

function alarmingAutoOpen(devices: readonly FloorDevice[]) {
  return devices
    .filter(
      (device) =>
        device.alarmOnly &&
        device.points.some(({ level }) => level === 'alarm'),
    )
    .map(({ id }) => id);
}

function placement(device: FloorDevice) {
  return {
    vertical: device.y > 62 ? 'above' : 'below',
    horizontal: device.x < 22 ? 'start' : device.x > 78 ? 'end' : 'center',
  };
}

/** 未指定是否顯示文字時，只有代表整台設備的標記顯示編號。 */
function markerLabel(device: FloorDevice, showLabels?: boolean) {
  if (showLabels !== undefined) return showLabels ? device.label : undefined;
  return device.points.length > 1 || device.iconSource === 'device'
    ? (device.code ?? device.id)
    : undefined;
}

/**
 * 以背景平面圖呈現設備標記。標記依圖面顯示寬度等比例縮放，
 * 卡片採滑鼠移入展開、點選固定、再點或點空白處收起的操作。
 */
export function FloorPlan({
  image,
  devices,
  markerBaseSize = defaultMarkerBaseSize,
  showLabels,
  scope,
  highlightedId,
  onAcknowledge,
  onMove,
  renderCardFooter,
}: {
  image: FloorPlanImage;
  devices: readonly FloorDevice[];
  markerBaseSize?: number;
  /** 所有標記下方是否顯示設備名稱 */
  showLabels?: boolean;
  /** 切換樓層等情境時重設卡片狀態 */
  scope?: string;
  /** 標示目前在圖面外指到的設備 */
  highlightedId?: string;
  onAcknowledge?: (device: FloorDevice, point: FloorPoint) => void;
  renderCardFooter?: (device: FloorDevice) => ReactNode;
  /** 提供時標記可拖曳，卡片改為只在點選時展開 */
  onMove?: (device: FloorDevice, position: MarkerPosition) => void;
}) {
  const cardPrefix = useId();
  const plan = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pinned, setPinned] = useState(
    () => new Set(alarmingAutoOpen(devices)),
  );
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();

  const alarming = alarmingAutoOpen(devices).join('|');
  const [tracked, setTracked] = useState({ scope, alarming });
  if (tracked.scope !== scope || tracked.alarming !== alarming) {
    const previous = new Set(
      tracked.scope === scope ? tracked.alarming.split('|') : [],
    );
    const current = new Set(alarming ? alarming.split('|') : []);
    if (tracked.scope !== scope) {
      setHovered(undefined);
      setFocused(undefined);
    }
    setTracked({ scope, alarming });
    setPinned((open) => {
      const next = new Set(tracked.scope === scope ? open : []);
      for (const id of previous) if (!current.has(id)) next.delete(id);
      for (const id of current) if (!previous.has(id)) next.add(id);
      return next;
    });
  }

  useLayoutEffect(() => {
    const element = plan.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function closeAll() {
      setPinned((open) => (open.size ? new Set<string>() : open));
      setHovered(undefined);
      setFocused(undefined);
    }
    function dismissOutside(event: PointerEvent) {
      const marker =
        event.target instanceof Element
          ? event.target.closest('.floor-marker')
          : null;
      if (!marker || !plan.current?.contains(marker)) closeAll();
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      const marker = document.activeElement?.closest('.floor-marker');
      if (marker && plan.current?.contains(marker))
        marker
          .querySelector<HTMLButtonElement>('.floor-marker__button')
          ?.focus();
      closeAll();
    }
    window.addEventListener('pointerdown', dismissOutside);
    window.addEventListener('keydown', dismissOnEscape);
    return () => {
      window.removeEventListener('pointerdown', dismissOutside);
      window.removeEventListener('keydown', dismissOnEscape);
    };
  }, []);

  function togglePinned(id: string) {
    const unpin = pinned.has(id);
    setPinned((open) => {
      const next = new Set(open);
      if (unpin) next.delete(id);
      else next.add(id);
      return next;
    });
    setFocused(undefined);
    if (unpin) setHovered(undefined);
  }

  const size = markerSize({
    displayWidth: width,
    nativeWidth: image.width,
    baseSize: markerBaseSize,
  });
  const movable = onMove !== undefined;
  const drag = useMarkerDrag({ plan, markerSize: size, onMove });

  return (
    <div
      className="floor-plan"
      ref={plan}
      style={
        {
          '--marker-size': `${size}px`,
          '--plan-ratio': image.width / image.height,
        } as CSSProperties
      }
    >
      <img
        src={image.src}
        alt={image.alt}
        width={image.width}
        height={image.height}
      />
      {devices.map((device) => {
        const summary = summarizeDevice(device);
        const label = markerLabel(device, device.showMarkerName ?? showLabels);
        const isPinned = pinned.has(device.id);
        const isOpen =
          drag.draggingId === undefined &&
          (isPinned ||
            (!movable && (hovered === device.id || focused === device.id)));
        const { vertical, horizontal } = placement(device);
        const cardId = `${cardPrefix}-${device.id}`;
        const state = summary.frame
          ? summary.frame === 'acknowledged'
            ? '，警報已確認'
            : '，有未確認警報'
          : summary.offline
            ? '，有點位離線'
            : summary.disabled
              ? '，通訊已停用'
              : '';
        return (
          <div
            key={device.id}
            className="floor-marker"
            style={{ left: `${device.x}%`, top: `${device.y}%` }}
            data-open={isOpen}
            data-pinned={isPinned}
            data-highlighted={device.id === highlightedId || undefined}
            data-movable={movable || undefined}
            data-dragging={drag.draggingId === device.id || undefined}
            data-vertical={vertical}
            data-horizontal={horizontal}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setHovered(device.id);
            }}
            onPointerLeave={() =>
              setHovered((current) =>
                current === device.id ? undefined : current,
              )
            }
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setFocused((current) =>
                  current === device.id ? undefined : current,
                );
            }}
          >
            <button
              type="button"
              className="status-marker floor-marker__button"
              aria-label={`${device.label} ${device.code ?? device.id}${state}`}
              aria-expanded={isOpen}
              aria-controls={cardId}
              data-point-alarm={summary.frame}
              data-disarmed={device.disarmed || undefined}
              onFocus={(event) => {
                if (event.currentTarget.matches(':focus-visible'))
                  setFocused(device.id);
              }}
              {...drag.handlers(device)}
              onClick={(event) => {
                if (!drag.consumeClick(event)) togglePinned(device.id);
              }}
            >
              <EquipmentIcon
                kind={summary.icon.kind}
                state={summary.icon.state}
              />
              <MarkerBadgeView badge={summary.badge} />
            </button>
            {label && (
              <span className="floor-marker__label" aria-hidden="true">
                {label}
              </span>
            )}
            <div
              className="floor-marker__card"
              id={cardId}
              role="group"
              aria-label={`${device.label} ${device.code ?? device.id}`}
              aria-hidden={!isOpen}
            >
              {/* 打開才放內容：卡片裡的控制摘要會向伺服器查詢並定時重讀 */}
              {isOpen && (
                <>
                  <DeviceCard
                    device={device}
                    onAcknowledge={
                      onAcknowledge && ((point) => onAcknowledge(device, point))
                    }
                  />
                  {renderCardFooter?.(device)}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
