import { Link } from 'react-router';
import { useState } from 'react';
import { loadEquipmentData, type PointLinks } from '@/features/equipment';
import type { VideoSource } from '@/features/cameras';
import { cleanSource, streamUrlError } from '@/features/cameras';
import { StreamSourceFields } from '@/features/cameras';
import {
  elevatorsOf,
  loadElevatorCameras,
  saveElevatorCameras,
} from '../api/elevator-store';
import { ElevatorCard } from './ElevatorCard';
import './elevator.css';

/** 工程區電梯圖控：點位沿用「設備與點位」，這裡只設定車廂監視器。 */
export function ElevatorEditor({
  controlSummary,
}: {
  controlSummary: PointLinks['controlSummary'];
}) {
  const [data] = useState(loadEquipmentData);
  const [cameras, setCameras] = useState(() => loadElevatorCameras(data));
  const elevators = elevatorsOf(data);
  const [selectedId, setSelectedId] = useState(elevators[0]?.id);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState('');
  const selected = elevators.find(({ id }) => id === selectedId);

  function update(id: string, change: Partial<VideoSource>) {
    setCameras((current) => ({
      ...current,
      [id]: { ...current[id], ...change },
    }));
    setDirty(true);
    setStatus('');
  }

  function save() {
    const invalid = elevators.filter(({ id }) => {
      const { url } = cameras[id];
      return url && streamUrlError(url);
    });
    if (invalid.length) {
      setSelectedId(invalid[0].id);
      setStatus(
        `尚未儲存，請修正監視器連結：${invalid.map(({ name }) => name).join('、')}。`,
      );
      return;
    }
    const clean = Object.fromEntries(
      Object.entries(cameras).map(([id, camera]) => [id, cleanSource(camera)]),
    );
    setCameras(clean);
    saveElevatorCameras(clean);
    setDirty(false);
    setStatus('已儲存，監控圖控重新載入後更新。');
  }

  if (!selected)
    return (
      <p className="panel">
        尚未建立電梯，請先到
        <Link to="/engineering?step=points">設備與點位</Link>新增。
      </p>
    );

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
          camera={cameras[selected.id]}
        />
        <form
          className="panel camera-fields"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <h2>{selected.name}</h2>
          <Link
            to={`/engineering?step=points&equipment=${encodeURIComponent(selected.id)}`}
          >
            修改點位
          </Link>
          <StreamSourceFields
            key={selected.id}
            legend="車廂監視器"
            camera={cameras[selected.id]}
            onChange={(change) => update(selected.id, change)}
          />
          <button className="primary" disabled={!dirty}>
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
