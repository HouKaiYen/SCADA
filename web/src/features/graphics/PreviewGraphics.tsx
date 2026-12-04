import { useState, type ComponentProps } from 'react';
import {
  EquipmentIcon,
  isEquipmentAlarmState,
} from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';
import { FloorPlanIconPreview } from './gallery/FloorPlanIconPreview';
import previewFloor from './preview-floor-3-12f.png';
import type { PreviewSubsystem } from '../subsystems/preview-subsystems';
import './gallery/scada-icon-catalog.css';
import './preview-graphics.css';

function GraphicLegendIcon(
  icon: Required<ComponentProps<typeof EquipmentIcon>>,
) {
  const alarm = isEquipmentAlarmState(icon.state)
    ? 'unacknowledged'
    : undefined;
  const badge = icon.state === 'offline' ? 'offline' : alarm;

  return (
    <span className="icon-catalog__marker" data-point-alarm={alarm}>
      <EquipmentIcon {...icon} />
      {badge && <PointStatusBadge state={badge} />}
    </span>
  );
}

export function PreviewGraphic({
  subsystem,
  editing,
}: {
  subsystem: PreviewSubsystem;
  editing: boolean;
}) {
  const key = 'scada-preview-position-' + subsystem.id;
  const [position, setPosition] = useState(() =>
    Number(localStorage.getItem(key) ?? 50),
  );
  const [saved, setSaved] = useState(false);
  const [showAlternate, setShowAlternate] = useState(false);
  const canControlHvac = !editing && subsystem.id === 'hvac';
  const reading = showAlternate ? subsystem.alternate : subsystem;

  return (
    <div className="overview">
      <FloorPlanIconPreview
        key={canControlHvac ? subsystem.id : String(showAlternate)}
        isGallery={false}
        background={previewFloor}
        points={[
          {
            ...reading.icon,
            id: subsystem.id,
            label: subsystem.asset,
            room: '3–12 樓',
            status: reading.state,
            reading: reading.unit,
            position,
            control: canControlHvac ? (
              <button
                type="button"
                className="graphic-equipment-switch"
                role="switch"
                aria-label="空調啟停"
                aria-checked={showAlternate}
                onClick={() => setShowAlternate((current) => !current)}
              >
                <EquipmentIcon
                  kind="switch"
                  state={showAlternate ? 'on' : 'off'}
                />
                {showAlternate ? '開啟' : '關閉'}
              </button>
            ) : undefined,
          },
        ]}
      />
      {!editing && !canControlHvac && (
        <div className="wide">
          <button
            type="button"
            aria-pressed={showAlternate}
            onClick={() => setShowAlternate((current) => !current)}
          >
            切換模擬狀態
          </button>
        </div>
      )}
      {editing && (
        <section className="panel wide">
          <h2>圖控編輯</h2>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              localStorage.setItem(key, String(position));
              setSaved(true);
            }}
          >
            <label htmlFor="position">主要點位水平位置</label>
            <input
              id="position"
              type="range"
              min="20"
              max="80"
              value={position}
              onChange={(event) => {
                setPosition(event.currentTarget.valueAsNumber);
                setSaved(false);
              }}
            />
            <button className="primary">儲存圖控</button>
            <output aria-live="polite">
              {saved ? '已儲存。重新載入監控圖控即可查看。' : ''}
            </output>
          </form>
        </section>
      )}
      <section className="panel wide">
        <h2>本頁圖例</h2>
        <ul className="legend">
          {[
            { ...subsystem.icon, label: subsystem.unit },
            { ...subsystem.alternate.icon, label: subsystem.alternate.unit },
          ].map(({ label, ...icon }) => (
            <li className="graphic-legend-item" key={label}>
              <GraphicLegendIcon {...icon} />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
