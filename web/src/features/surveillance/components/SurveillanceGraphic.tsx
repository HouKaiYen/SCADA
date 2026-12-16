import type { PointLinks } from '@/features/equipment';
import { useState, type ReactNode } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import { GraphicBoard } from '@/features/graphics';
import { PinnedEquipment } from '@/features/graphics';
import { loadMarkerSize } from '@/features/graphics';
import type { SitePage } from '@/features/site';
import { cameraLegend } from '../model/camera-legend';
import { loadCameras } from '@/features/cameras';
import { CameraFeed, CameraFeedDialog } from '@/features/cameras';
import { CameraPlan } from './CameraPlan';
import { cameraStatus } from '@/features/cameras';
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
  const [cameras] = useState(() => loadCameras(floor));
  const [markerBaseSize] = useState(() => loadMarkerSize('surveillance'));
  const [selectedId, setSelectedId] = useState(cameras[0]?.id);
  const [enlarged, setEnlarged] = useState(false);
  const selected = cameras.find(({ id }) => id === selectedId);

  return (
    <GraphicBoard
      legend={cameraLegend}
      side={
        <>
          <section className="panel camera-side">
            {selected ? (
              <>
                <h2>
                  {selected.name} <small>{selected.id}</small>
                </h2>
                <CameraFeed camera={selected} />
                <button
                  type="button"
                  disabled={cameraStatus(selected) !== 'online'}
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
                        aria-pressed={camera.id === selectedId}
                        onClick={() => setSelectedId(camera.id)}
                      >
                        <span>{camera.name}</span>
                        <small>
                          {cameraStatus(camera) === 'online'
                            ? camera.id
                            : '無影像'}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>本頁尚未設定攝影機。</p>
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
          selectedId={selectedId}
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
