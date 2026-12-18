import { useState } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import { GraphicBoard } from '@/features/graphics';
import { loadMarkerSize, saveMarkerSize } from '@/features/graphics';
import { MarkerSizeFields } from '@/features/graphics';
import type { SitePage } from '@/features/site';
import { defaultCameras, loadCameras, saveCameras } from '@/features/cameras';
import { CameraPlan } from './CameraPlan';
import {
  cameraStatus,
  newCamera,
  shortCameraId,
  type Camera,
} from '@/features/cameras';
import { cameraLegend } from '../model/camera-legend';
import { cleanSource, streamUrlError } from '@/features/cameras';
import { StreamSourceFields } from '@/features/cameras';
import './surveillance.css';

const statusText = { online: '', offline: '影像中斷', unset: '未設定來源' };

/** 工程區監視：新增攝影機、設定影像來源，並在圖面調整位置、朝向與視角。 */
export function SurveillanceEditor({
  floor,
  image,
  dirty,
  onDirtyChange,
}: {
  floor: SitePage;
  image: FloorPlanImage;
  dirty: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [cameras, setCameras] = useState(() => loadCameras(floor));
  const [markerBaseSize, setMarkerBaseSize] = useState(() =>
    loadMarkerSize('surveillance'),
  );
  const [selectedId, setSelectedId] = useState(cameras[0]?.id);
  const [status, setStatus] = useState('');
  const selected = cameras.find(({ id }) => id === selectedId);

  function touch() {
    setStatus('');
    onDirtyChange(true);
  }
  function update(change: (current: Camera[]) => Camera[]) {
    setCameras(change);
    touch();
  }
  const patch = (id: string, change: Partial<Camera>) =>
    update((current) =>
      current.map((camera) =>
        camera.id === id ? { ...camera, ...change } : camera,
      ),
    );

  async function save() {
    const invalid = cameras.filter(({ url }) => url && streamUrlError(url));
    if (invalid.length) {
      setSelectedId(invalid[0].id);
      setStatus(
        `尚未儲存，請修正影像連結：${invalid.map(({ name }) => name).join('、')}。`,
      );
      return;
    }
    try {
      await saveMarkerSize('surveillance', markerBaseSize);
    } catch {
      setStatus(
        '尚未儲存：標記大小無法存到伺服器，可能已被他人更新或沒有權限。',
      );
      return;
    }
    const clean = cameras.map(cleanSource);
    setCameras(clean);
    saveCameras(floor, clean);
    onDirtyChange(false);
    setStatus('已儲存，監控圖控重新載入後更新。');
  }

  return (
    <GraphicBoard
      legend={cameraLegend}
      toolbar={
        <div className="camera-toolbar">
          <div className="camera-toolbar__cameras">
            <ul className="camera-list camera-list--row">
              {cameras.map((camera) => (
                <li key={camera.id}>
                  <button
                    type="button"
                    aria-pressed={camera.id === selectedId}
                    onClick={() => setSelectedId(camera.id)}
                  >
                    <span>{camera.name}</span>
                    <small>
                      {statusText[cameraStatus(camera)] ||
                        shortCameraId(camera.id)}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => {
                const camera = newCamera(floor, cameras);
                update((current) => [...current, camera]);
                setSelectedId(camera.id);
              }}
            >
              ＋ 新增攝影機
            </button>
          </div>
          {selected && (
            <span className="camera-hint">
              拖曳橘色圓點或扇形轉向，拖曳白色圓點調整視角，按住 Shift 每次
              15°。
            </span>
          )}
        </div>
      }
      side={
        <form
          className="panel camera-fields"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {!selected && <p>本頁尚無攝影機，請按上方「＋ 新增攝影機」。</p>}
          {selected && (
            <>
              <h2>
                {selected.name} <small>{selected.id}</small>
              </h2>
              <label>
                名稱
                <input
                  value={selected.name}
                  onChange={(event) =>
                    patch(selected.id, { name: event.target.value })
                  }
                />
              </label>
              <StreamSourceFields
                key={selected.id}
                camera={selected}
                onChange={(change) => patch(selected.id, change)}
              />
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm(`確定刪除「${selected.name}」？`)) return;
                  const rest = cameras.filter(({ id }) => id !== selected.id);
                  update(() => rest);
                  setSelectedId(rest[0]?.id);
                }}
              >
                刪除此攝影機
              </button>
            </>
          )}
          <MarkerSizeFields
            value={markerBaseSize}
            onChange={(value) => {
              setMarkerBaseSize(value);
              touch();
            }}
          />
          <button
            type="button"
            onClick={() => {
              if (!window.confirm('要恢復本頁的預設攝影機嗎？儲存後才會生效。'))
                return;
              const demo = defaultCameras(floor);
              update(() => demo);
              setSelectedId(demo[0]?.id);
            }}
          >
            恢復本頁預設
          </button>
          <button className="primary" disabled={!dirty}>
            儲存圖控
          </button>
          <output aria-live="polite">
            {status || (dirty ? '有未儲存的變更。' : '')}
          </output>
        </form>
      }
    >
      <CameraPlan
        image={image}
        cameras={cameras}
        selectedId={selectedId}
        markerBaseSize={markerBaseSize}
        onSelect={({ id }) => setSelectedId(id)}
        onMove={({ id }, position) => {
          setSelectedId(id);
          patch(id, position);
        }}
        onViewChange={({ id }, view) => patch(id, view)}
      />
    </GraphicBoard>
  );
}
