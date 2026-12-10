import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { FloorPlanImage } from '../../shared/floor-plan/FloorPlan';
import type { MarkerPosition } from '../../shared/floor-plan/marker-position';
import { markerSize } from '../../shared/floor-plan/marker-scale';
import { useMarkerDrag } from '../../shared/floor-plan/use-marker-drag';
import {
  cameraStatus,
  coveragePath,
  pointAt,
  shortCameraId,
  type Camera,
  type CameraView,
} from './cameras';
import { CameraViewHandles } from './CameraViewHandles';
import '../../shared/floor-plan/floor-plan.css';
import '../../shared/ui/status-marker.css';
import './surveillance.css';

/** 扇形長度占圖面寬度的比例，僅示意方向與角度 */
const rangeRatio = 0.13;

/** 平面圖上的攝影機與視角扇形；點選後由側邊顯示影像。 */
export function CameraPlan({
  image,
  cameras,
  selectedId,
  markerBaseSize,
  onSelect,
  onMove,
  onViewChange,
}: {
  image: FloorPlanImage;
  cameras: readonly Camera[];
  selectedId?: string;
  markerBaseSize: number;
  onSelect: (camera: Camera) => void;
  onMove?: (camera: Camera, position: MarkerPosition) => void;
  /** 提供時可在圖面調整選取攝影機的朝向與視角 */
  onViewChange?: (camera: Camera, view: CameraView) => void;
}) {
  const plan = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = plan.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const size = markerSize({
    displayWidth: width,
    nativeWidth: image.width,
    baseSize: markerBaseSize,
  });
  const drag = useMarkerDrag<Camera>({ plan, markerSize: size, onMove });
  const range = image.width * rangeRatio;
  const centerOf = ({ x, y }: MarkerPosition) => ({
    x: (x / 100) * image.width,
    y: (y / 100) * image.height,
  });
  const selected = cameras.find(({ id }) => id === selectedId);

  return (
    <div
      className="floor-plan camera-plan"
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
      <svg
        ref={svg}
        className="camera-plan__coverage"
        viewBox={`0 0 ${image.width} ${image.height}`}
        aria-hidden={onViewChange ? undefined : true}
      >
        {cameras.map((camera) => {
          const center = centerOf(camera);
          const tip = pointAt(center, range, camera.bearing);
          return (
            <g
              key={camera.id}
              data-selected={camera.id === selectedId}
              data-offline={cameraStatus(camera) !== 'online'}
            >
              <path d={coveragePath(center, range, camera)} />
              <line x1={center.x} y1={center.y} x2={tip.x} y2={tip.y} />
            </g>
          );
        })}
        {selected && onViewChange && (
          <CameraViewHandles
            key={selected.id}
            svg={svg}
            camera={selected}
            center={centerOf(selected)}
            range={range}
            onChange={(view) => onViewChange(selected, view)}
          />
        )}
      </svg>
      {cameras.map((camera) => (
        <div
          key={camera.id}
          className="floor-marker"
          style={{ left: `${camera.x}%`, top: `${camera.y}%` }}
          data-movable={onMove ? true : undefined}
          data-dragging={drag.draggingId === camera.id || undefined}
          data-pinned={camera.id === selectedId}
        >
          <button
            type="button"
            className="status-marker floor-marker__button camera-plan__marker"
            aria-label={`${camera.name} ${camera.id}${cameraStatus(camera) === 'online' ? '' : '，無影像'}`}
            aria-pressed={camera.id === selectedId}
            data-offline={cameraStatus(camera) !== 'online' || undefined}
            {...drag.handlers(camera)}
            onClick={(event) => {
              if (!drag.consumeClick(event)) onSelect(camera);
            }}
          >
            <svg
              viewBox="-10 -10 20 20"
              aria-hidden="true"
              style={{ transform: `rotate(${camera.bearing - 90}deg)` }}
            >
              <path d="M-7-4h9v8h-9zM2-2l5-3v10L2 2" />
            </svg>
          </button>
          <span className="floor-marker__label" aria-hidden="true">
            {shortCameraId(camera.id)}
          </span>
        </div>
      ))}
    </div>
  );
}
