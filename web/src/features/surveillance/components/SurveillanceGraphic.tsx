import type { PointLinks } from '@/features/equipment';
import { useState, type ReactNode } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import { GraphicBoard } from '@/features/graphics';
import { PinnedEquipment } from '@/features/graphics';
import { loadMarkerSize } from '@/features/graphics';
import type { SitePage } from '@/features/site';
import { cameraLegend } from '../model/camera-legend';
import {
  CameraFeed,
  CameraFeedDialog,
  noVideo,
  useCameras,
} from '@/features/cameras';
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
  const [markerBaseSize] = useState(() => loadMarkerSize('surveillance'));
  const [selectedId, setSelectedId] = useState<string>();
  const [enlarged, setEnlarged] = useState(false);
  // 伺服器只知道主機是否連得上，且定期才更新；正在看的這台以實際播放結果為準
  const [playback, setPlayback] = useState<boolean>();
  const listed = query.data ?? [];
  const playingId = (listed.find(({ id }) => id === selectedId) ?? listed.at(0))
    ?.id;
  const cameras = listed.map((camera) =>
    playback !== undefined && camera.id === playingId
      ? { ...camera, online: playback }
      : camera,
  );
  const selected = cameras.find(({ id }) => id === playingId);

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
                <CameraFeed
                  camera={selected}
                  onState={(state) =>
                    setPlayback(
                      state === 'loading' ? undefined : state === 'playing',
                    )
                  }
                />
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
                        <small>{noVideo(camera) ?? camera.code}</small>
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
