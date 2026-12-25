import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  type Equipment,
  type EquipmentData,
  loadEquipmentData,
  type PointLinks,
} from '@/features/equipment';
import {
  StreamSourceFields,
  useSourceDraft,
  type VideoSource,
} from '@/features/cameras';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  camerasOf,
  elevatorCamerasQuery,
  elevatorsOf,
  saveElevatorCameras,
} from '../api/elevator-cameras';
import { ElevatorCard } from './ElevatorCard';
import './elevator.css';

/** 工程區電梯圖控：點位沿用「設備與點位」，這裡只設定車廂監視器。 */
export function ElevatorEditor({
  controlSummary,
}: {
  controlSummary: PointLinks['controlSummary'];
}) {
  const [data] = useState(loadEquipmentData);
  const elevators = elevatorsOf(data);
  const query = useQuery(elevatorCamerasQuery);
  if (!elevators.length)
    return (
      <p className="panel">
        尚未建立電梯，請先到
        <Link to="/engineering?step=points">設備與點位</Link>新增。
      </p>
    );
  if (query.data)
    return (
      <CameraEditor
        data={data}
        elevators={elevators}
        saved={camerasOf(elevators, query.data)}
        controlSummary={controlSummary}
      />
    );
  return query.error ? (
    <LoadError
      what="車廂監視器"
      error={query.error}
      onRetry={() => void query.refetch()}
    />
  ) : (
    <LoadingBlock what="車廂監視器" minHeight={300} />
  );
}

function CameraEditor({
  data,
  elevators,
  saved,
  controlSummary,
}: {
  data: EquipmentData;
  elevators: readonly Equipment[];
  saved: readonly VideoSource[];
  controlSummary: PointLinks['controlSummary'];
}) {
  const client = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const {
    items: cameras,
    update: change,
    submit,
    saving,
  } = useSourceDraft<VideoSource>({
    saved,
    queryKey: elevatorCamerasQuery.queryKey,
    read: async () =>
      camerasOf(
        elevators,
        await client.fetchQuery({ ...elevatorCamerasQuery, staleTime: 0 }),
      ),
    save: saveElevatorCameras,
    onDirtyChange: setDirty,
  });
  const [selectedId, setSelectedId] = useState(elevators[0].id);
  const [status, setStatus] = useState('');
  const selected =
    elevators.find(({ id }) => id === selectedId) ?? elevators[0];
  const camera = cameras.find(({ id }) => id === selected.id);

  function update(id: string, next: Partial<VideoSource>) {
    setStatus('');
    change((current) =>
      current.map((item) => (item.id === id ? { ...item, ...next } : item)),
    );
  }

  async function save() {
    const failure = await submit();
    if (failure?.id) setSelectedId(failure.id);
    setStatus(failure?.message ?? '已儲存。');
  }

  return (
    <div className="elevators">
      <div className="elevators__toolbar camera-toolbar__cameras">
        {elevators.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === selected.id}
            onClick={() => setSelectedId(id)}
          >
            {name}
          </button>
        ))}
        <Link to="/engineering?step=points">＋ 到「設備與點位」新增電梯</Link>
      </div>
      <div className="elevator-editor">
        <ElevatorCard
          preview
          key={selected.id}
          equipment={selected}
          data={data}
          controlSummary={controlSummary}
          camera={camera}
        />
        <form
          className="panel camera-fields"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <h2>{selected.name}</h2>
          <Link
            to={`/engineering?step=points&equipment=${encodeURIComponent(selected.id)}`}
          >
            修改點位
          </Link>
          {camera && (
            <StreamSourceFields
              key={selected.id}
              legend="車廂監視器"
              camera={camera}
              onChange={(next) => update(selected.id, next)}
            />
          )}
          <button className="primary" disabled={!dirty || saving}>
            儲存圖控
          </button>
          <output aria-live="polite">
            {status || (dirty ? '有未儲存的變更。' : '')}
          </output>
        </form>
      </div>
    </div>
  );
}
