import type { ReactNode } from 'react';
import { StatusMarker } from '@/shared/ui/StatusMarker';
import type { MarkerPosition } from '@/shared/floor-plan/marker-position';
import { coverageRatio } from '@/features/surveillance/camera-coverage';
import { coveragePath, type Camera } from '@/features/surveillance/cameras';
import '@/shared/ui/status-marker.css';
import '@/features/surveillance/surveillance.css';
import './alarm-location.css';

/**
 * 警報位置的平面圖：設備位置與攝影機視角。
 * selectedIds 有值時，未選的攝影機淡化顯示（彈出視窗選擇用）。
 */
export function LocationPlan({
  src,
  alt,
  size,
  position,
  cameras,
  selectedIds,
  highlightedId,
  marker,
}: {
  src: string;
  alt: string;
  size: { readonly width: number; readonly height: number };
  position: MarkerPosition;
  cameras: readonly Camera[];
  selectedIds?: ReadonlySet<string>;
  /** 特別標示的攝影機（例如滑鼠指到預覽卡片時） */
  highlightedId?: string;
  /** 設備的標記 */
  marker: ReactNode;
}) {
  const range = size.width * coverageRatio;
  const center = (camera: Camera) => ({
    x: (camera.x / 100) * size.width,
    y: (camera.y / 100) * size.height,
  });
  const dimmed = (camera: Camera) =>
    selectedIds !== undefined && !selectedIds.has(camera.id);
  return (
    <div
      className="alarm-location__plan"
      style={{ aspectRatio: `${size.width} / ${size.height}` }}
    >
      <img src={src} alt={alt} />
      <svg
        className="camera-plan__coverage"
        viewBox={`0 0 ${size.width} ${size.height}`}
        aria-hidden="true"
      >
        {cameras.map((camera) => (
          <g
            key={camera.id}
            data-offline={dimmed(camera) || undefined}
            data-selected={camera.id === highlightedId || undefined}
          >
            <path d={coveragePath(center(camera), range, camera)} />
          </g>
        ))}
      </svg>
      {cameras.map((camera) => (
        <span
          key={camera.id}
          className="alarm-location__camera"
          data-dimmed={dimmed(camera) || undefined}
          data-highlighted={camera.id === highlightedId || undefined}
          style={{ left: `${camera.x}%`, top: `${camera.y}%` }}
          title={camera.name}
        >
          <StatusMarker kind="camera" state="normal" />
          <small>{camera.name}</small>
        </span>
      ))}
      <span
        className="alarm-location__marker"
        style={{ left: `${position.x}%`, top: `${position.y}%` }}
      >
        {marker}
      </span>
    </div>
  );
}
