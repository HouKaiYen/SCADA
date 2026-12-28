import { useState } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import { GraphicBoard } from '@/features/graphics';
import { loadMarkerSize, saveMarkerSize } from '@/features/graphics';
import { MarkerSizeFields } from '@/features/graphics';
import type { SitePage } from '@/features/site';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { confirmAction, LoadError, LoadingBlock, PageSave } from '@/shared/ui';
import {
  type Camera,
  camerasQuery,
  newCamera,
  noVideo,
  saveCameras,
  StreamSourceFields,
  useSourceDraft,
} from '@/features/cameras';
import { CameraPlan } from './CameraPlan';
import { cameraLegend } from '../model/camera-legend';
import './surveillance.css';

type Props = {
  displayFields?: React.ReactNode;
  saveDisplay?: () => Promise<void>;
  floor: SitePage;
  image: FloorPlanImage;
  dirty: boolean;
  onDirtyChange: (dirty: boolean) => void;
};

/** 工程區監視：新增攝影機、設定影像來源，並在圖面調整位置、朝向與視角。 */
export function SurveillanceEditor(props: Props) {
  const query = useQuery(camerasQuery(props.floor.id));
  if (query.data) return <CameraEditor {...props} saved={query.data} />;
  return query.error ? (
    <LoadError
      what="攝影機"
      error={query.error}
      onRetry={() => void query.refetch()}
    />
  ) : (
    <LoadingBlock what="攝影機" minHeight={400} />
  );
}

function CameraEditor({
  floor,
  image,
  dirty,
  onDirtyChange,
  displayFields,
  saveDisplay,
  saved,
}: Props & { saved: readonly Camera[] }) {
  const client = useQueryClient();
  const query = camerasQuery(floor.id);
  const {
    items: cameras,
    update: change,
    submit,
    saving,
  } = useSourceDraft<Camera>({
    saved,
    queryKey: query.queryKey,
    read: () => client.fetchQuery({ ...query, staleTime: 0 }),
    save: (base, items) => saveCameras(floor.id, base, items),
    onDirtyChange,
  });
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
  function update(next: (current: readonly Camera[]) => readonly Camera[]) {
    setStatus('');
    change(next);
  }
  const patch = (id: string, change: Partial<Camera>) =>
    update((current) =>
      current.map((camera) =>
        camera.id === id ? { ...camera, ...change } : camera,
      ),
    );

  async function save() {
    try {
      await saveMarkerSize('surveillance', markerBaseSize);
      await saveDisplay?.();
    } catch {
      setStatus(
        '尚未儲存：圖控設定無法存到伺服器，可能已被他人更新或沒有權限。',
      );
      return;
    }
    const failure = await submit();
    if (failure) {
      if (failure.id) setSelectedId(failure.id);
      setStatus(failure.message);
      return;
    }
    onDirtyChange(false);
    setStatus('已儲存。');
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
                    <small>{noVideo(camera) ?? camera.code}</small>
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => {
                const camera = newCamera(crypto.randomUUID(), cameras);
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
                {selected.name} <small>{selected.code}</small>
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
                onClick={async () => {
                  if (
                    !(await confirmAction({
                      action: '刪除',
                      message: `確定刪除「${selected.name}」？`,
                      danger: true,
                    }))
                  )
                    return;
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
          {displayFields}
          <PageSave
            dirty={dirty}
            saving={saving}
            status={status}
            error={dirty ? status : ''}
          />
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
