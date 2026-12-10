import { useState } from 'react';
import { GraphicBoard } from '../graphics/GraphicBoard';
import { previewFloorImage } from '../graphics/devices/preview-floor';
import { loadMarkerSize } from '../graphics/graphic-layout-store';
import { cameraLegend } from './camera-legend';
import { loadCameras } from './camera-store';
import { CameraFeed, CameraFeedDialog } from './CameraFeed';
import { CameraPlan } from './CameraPlan';
import { cameraStatus } from './cameras';
import './surveillance.css';

/** 監控區監視：平面圖顯示攝影機位置與視角，側邊預覽影像並可開大視窗。 */
export function SurveillanceGraphic({ floor }: { floor: number }) {
  const [cameras] = useState(() => loadCameras(floor));
  const [markerBaseSize] = useState(() => loadMarkerSize('surveillance'));
  const [selectedId, setSelectedId] = useState(cameras[0]?.id);
  const [enlarged, setEnlarged] = useState(false);
  const selected = cameras.find(({ id }) => id === selectedId);

  return (
    <GraphicBoard
      legend={cameraLegend}
      side={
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
              <h3>本樓層攝影機</h3>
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
            <p>本樓層尚未設定攝影機。</p>
          )}
        </section>
      }
    >
      <CameraPlan
        image={previewFloorImage(floor)}
        cameras={cameras}
        selectedId={selectedId}
        markerBaseSize={markerBaseSize}
        onSelect={({ id }) => setSelectedId(id)}
      />
      {enlarged && selected && (
        <CameraFeedDialog
          camera={selected}
          onClose={() => setEnlarged(false)}
        />
      )}
    </GraphicBoard>
  );
}
