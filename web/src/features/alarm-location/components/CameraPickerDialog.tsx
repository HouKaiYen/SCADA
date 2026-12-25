import { useEffect, useRef, useState } from 'react';
import { EquipmentIcon } from '@/shared/ui';
import {
  defaultEquipmentIcon,
  type Equipment,
  type EquipmentData,
} from '@/features/equipment';
import { usePlanSrc } from '@/features/site';
import { toggleCamera } from '@/features/cameras';
import { type Camera, CameraFeed } from '@/features/cameras';
import { locationOf } from '../model/alarm-location';
import { LocationPlan } from './LocationPlan';
import './alarm-location.css';

/**
 * 選擇警報位置畫面要列出的攝影機：每台可看影像，照得到設備位置的標示「推薦」並排在前面，可自由勾選；
 * 指到某台時在平面圖上標示。
 * 攝影機本身在「圖控 › 監視」設定，提供前往連結。
 */
export function CameraPickerDialog({
  equipment,
  data,
  cameras: available,
  onChange,
  onClose,
}: {
  equipment: Equipment;
  data: EquipmentData;
  /** 設備所在頁面的全部攝影機 */
  cameras: readonly Camera[];
  onChange: (next: EquipmentData) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [highlighted, setHighlighted] = useState<string>();
  const [watching, setWatching] = useState<string>();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const place = locationOf(equipment, data, available);
  const src = usePlanSrc(place?.floor.plan);
  const surveillanceHref = `/engineering/graphics/surveillance?${new URLSearchParams(
    place ? { page: place.floor.id } : {},
  )}`;
  const selected = new Set(place?.listed.map(({ id }) => id));
  const cameras = place
    ? [...place.cameras].sort(
        (a, b) =>
          Number(place.autoIds.has(b.id)) - Number(place.autoIds.has(a.id)),
      )
    : [];

  function toggle(id: string, listed: boolean) {
    if (!place) return;
    const alarmCameras = toggleCamera(
      equipment.alarmCameras ?? { include: [], exclude: [] },
      id,
      place.autoIds.has(id),
      listed,
    );
    onChange({
      ...data,
      equipment: data.equipment.map((item) =>
        item.id === equipment.id ? { ...item, alarmCameras } : item,
      ),
    });
  }

  return (
    <dialog
      ref={dialog}
      className="page-plan-dialog camera-picker"
      aria-labelledby="camera-picker-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="page-plan-body">
        <h3 id="camera-picker-title">
          {equipment.name} 警報位置的攝影機
          {place && <small>（{place.floor.name}）</small>}
        </h3>
        <p className="hint">
          攝影機的位置、朝向與影像來源在「圖控 › 監視」設定。{' '}
          <a href={surveillanceHref} target="_blank" rel="noreferrer">
            前往監視圖控設定攝影機
          </a>
        </p>
        {cameras.length === 0 ? (
          <p>
            {place?.floor.name ?? '所在頁面'}
            尚未設定攝影機，請先到監視圖控新增。
          </p>
        ) : (
          <>
            {place && src && (
              <LocationPlan
                src={src}
                alt={`${place.floor.name} 平面圖`}
                size={place.size}
                position={place.position}
                cameras={place.cameras}
                selectedIds={selected}
                highlightedId={highlighted}
                marker={
                  <span className="status-marker">
                    <EquipmentIcon
                      kind={
                        equipment.icon ??
                        defaultEquipmentIcon(equipment.subsystemId)
                      }
                    />
                  </span>
                }
              />
            )}
            <ul className="camera-picker__list">
              {cameras.map((camera) => (
                <li
                  key={camera.id}
                  data-selected={selected.has(camera.id) || undefined}
                  onPointerEnter={() => setHighlighted(camera.id)}
                  onPointerLeave={() => setHighlighted(undefined)}
                  onFocus={() => setHighlighted(camera.id)}
                  onBlur={() => setHighlighted(undefined)}
                >
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.has(camera.id)}
                      onChange={(event) =>
                        toggle(camera.id, event.currentTarget.checked)
                      }
                    />
                    {camera.name}
                    {place?.autoIds.has(camera.id) && (
                      <small className="camera-picker__recommended">
                        推薦：照得到設備位置
                      </small>
                    )}
                  </label>
                  {/* 一次只播放一台，避免同時連到整頁的攝影機 */}
                  {watching === camera.id && <CameraFeed camera={camera} />}
                  <button
                    type="button"
                    aria-expanded={watching === camera.id}
                    disabled={!camera.configured}
                    onClick={() =>
                      setWatching(
                        watching === camera.id ? undefined : camera.id,
                      )
                    }
                  >
                    {watching === camera.id ? '關閉影像' : '看影像'}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <button
          type="button"
          className="primary"
          onClick={() => dialog.current?.close()}
        >
          完成
        </button>
      </div>
    </dialog>
  );
}
