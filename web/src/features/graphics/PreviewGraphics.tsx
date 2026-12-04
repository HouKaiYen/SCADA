import { useState, type ComponentProps } from 'react';
import { PreviewIntercomCard } from '../intercom/PreviewIntercomCard';
import {
  EquipmentIcon,
  isEquipmentAlarmState,
} from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';
import { AtsIconPreview } from './gallery/AtsIconPreview';
import { CameraCoveragePreview } from './gallery/CameraCoveragePreview';
import { FloorPlanIconPreview } from './gallery/FloorPlanIconPreview';
import { LightingCircuitPreview } from './gallery/LightingCircuitPreview';
import { previewFloorPoints } from './preview-floor-points';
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
  const reading = showAlternate ? subsystem.alternate : subsystem;
  const { room, companion } = previewFloorPoints[subsystem.id];

  return (
    <div className="overview">
      {!editing && subsystem.id === 'lighting' && (
        <LightingCircuitPreview primary />
      )}
      {!editing && (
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
      <FloorPlanIconPreview
        key={String(showAlternate)}
        title={subsystem.name + '示範圖控'}
        isGallery={false}
        points={[
          {
            ...reading.icon,
            id: subsystem.id,
            label: subsystem.asset,
            room,
            status: reading.state,
            reading: reading.unit,
            position,
          },
          companion,
        ]}
      />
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
            {
              kind: companion.kind,
              state: companion.state,
              label: companion.status,
            },
          ].map(({ label, ...icon }) => (
            <li className="graphic-legend-item" key={label}>
              <GraphicLegendIcon {...icon} />
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </section>
      {!editing && subsystem.id === 'intercom' && <PreviewIntercomCard />}
      {!editing && subsystem.id === 'surveillance' && <CameraCoveragePreview />}
      {!editing && subsystem.id === 'power' && <AtsIconPreview />}
    </div>
  );
}
