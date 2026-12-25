import type { PointLinks } from '@/features/equipment';
import { useState, type ReactNode } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import { GraphicBoard } from '@/features/graphics';
import { PinnedEquipment } from '@/features/graphics';
import { loadMarkerSize } from '@/features/graphics';
import type { SitePage } from '@/features/site';
import { cameraLegend } from '../model/camera-legend';
import { CameraFeed, CameraFeedDialog, useCameras } from '@/features/cameras';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { CameraPlan } from './CameraPlan';
import './surveillance.css';

/** 監控區監視：平面圖顯示攝影機位置與視角，側邊預覽影像並可開大視窗。 */
export function SurveillanceGraphic({
  floor,
  image,
  notice,
  controlSummary,
}: {
  controlSummary: PointLinks['controlSummary'];
  floor: SitePage;
  image?: FloorPlanImage;
  /** 沒有平面圖時取代圖面，仍可由清單看影像 */
  notice?: ReactNode;
}) {
  const query = useCameras(floor.id);
  const cameras = query.data ?? [];
  const [markerBaseSize] = useState(() => loadMarkerSize('surveillance'));
  const [selectedId, setSelectedId] = useState<string>();
  const [enlarged, setEnlarged] = useState(false);
  const selected = cameras.find(({ id }) => id === selectedId) ?? cameras.at(0);

  return (
    <GraphicBoard
      legend={cameraLegend}
      side={
        <>
          <section className="panel camera-side">
            {selected ? (
              <>
                <h2>
                  {selected.name} <small>{selected.code}</small>
                </h2>
                <CameraFeed camera={selected} />
                <button
                  type="button"
                  disabled={!selected.configured}
                  onClick={() => setEnlarged(true)}
                >
                  開啟大視窗
                </button>
                <h3>本頁攝影機</h3>
                <ul className="camera-list">
                  {cameras.map((camera) => (
                    <li key={camera.id}>
                      <button
                        type="button"
                        aria-pressed={camera.id === selected.id}
                        onClick={() => setSelectedId(camera.id)}
                      >
                        <span>{camera.name}</span>
                        <small>
                          {camera.configured ? camera.code : '未設定來源'}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : query.data ? (
              <p>本頁尚未設定攝影機。</p>
            ) : query.error ? (
              <LoadError
                what="攝影機"
                error={query.error}
                onRetry={() => void query.refetch()}
              />
            ) : (
              <LoadingBlock what="攝影機" minHeight={200} />
            )}
          </section>
          <PinnedEquipment
            subsystemId="surveillance"
            pageId={floor.id}
            controlSummary={controlSummary}
          />
        </>
      }
    >
      {image ? (
        <CameraPlan
          image={image}
          cameras={cameras}
          selectedId={selected?.id}
          markerBaseSize={markerBaseSize}
          onSelect={({ id }) => setSelectedId(id)}
        />
      ) : (
        notice
      )}
      {enlarged && selected && (
        <CameraFeedDialog
          camera={selected}
          onClose={() => setEnlarged(false)}
        />
      )}
    </GraphicBoard>
  );
}
