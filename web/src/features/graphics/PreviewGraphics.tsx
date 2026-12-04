import { useState, type ComponentProps } from 'react';
import { PreviewIntercomCard } from '../intercom/PreviewIntercomCard';
import {
  EquipmentIcon,
  isEquipmentAlarmState,
} from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';
import { AtsIconPreview } from './gallery/AtsIconPreview';
import { CameraCoveragePreview } from './gallery/CameraCoveragePreview';
import { LightingCircuitPreview } from './gallery/LightingCircuitPreview';

import type { PreviewSubsystem } from '../subsystems/preview-subsystems';
import './gallery/scada-icon-catalog.css';
import './preview-graphics.css';

type ReadingIcon = Required<ComponentProps<typeof EquipmentIcon>>;

function GraphicMarker({
  icon,
  acknowledged = false,
}: {
  icon: ReadingIcon;
  acknowledged?: boolean;
}) {
  const alarm = isEquipmentAlarmState(icon.state)
    ? acknowledged
      ? 'acknowledged'
      : 'unacknowledged'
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
  const key = `scada-preview-position-${subsystem.id}`;
  const [position, setPosition] = useState(() =>
    Number(localStorage.getItem(key) ?? 50),
  );
  const [saved, setSaved] = useState(false);
  const [showAlternate, setShowAlternate] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const alternate = 'alternate' in subsystem ? subsystem.alternate : null;
  const reading = alternate && showAlternate ? alternate : subsystem;
  const icon = 'icon' in reading ? reading.icon : null;
  const alarm = icon && isEquipmentAlarmState(icon.state);
  const states =
    subsystem.id === 'lighting' ? ['正常', '離線'] : ['正常', '異常', '離線'];

  return (
    <div className="overview">
      <section className="panel wide">
        <h2>{editing ? '圖控編輯' : '即時圖控'}</h2>
        <div className="diagram">
          <div className="diagram-node" style={{ left: `${position}%` }}>
            {icon && <GraphicMarker icon={icon} acknowledged={acknowledged} />}
            <span className="status" data-state={reading.state}>
              {reading.state}
            </span>
            <strong>{subsystem.asset}</strong>
            <small>{reading.unit}</small>
            {alarm && (
              <small>{acknowledged ? '已確認・未復歸' : '未確認'}</small>
            )}
          </div>
        </div>
        {!editing && alternate && (
          <div className="actions">
            <button
              type="button"
              aria-pressed={showAlternate}
              onClick={() => {
                setShowAlternate((current) => !current);
                setAcknowledged(false);
              }}
            >
              切換模擬狀態
            </button>
            {alarm && !acknowledged && (
              <button type="button" onClick={() => setAcknowledged(true)}>
                示範確認警報
              </button>
            )}
          </div>
        )}
        {editing && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              localStorage.setItem(key, String(position));
              setSaved(true);
            }}
          >
            <label htmlFor="position">元件水平位置</label>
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
        )}
        {subsystem.id === 'intercom' && <PreviewIntercomCard />}
        <h3>本頁圖例</h3>
        <ul className="legend">
          {'icon' in subsystem
            ? [subsystem, subsystem.alternate].map(({ icon, unit }) => (
                <li className="graphic-legend-item" key={unit}>
                  <GraphicMarker icon={icon} />
                  <span>{unit}</span>
                </li>
              ))
            : states.map((state) => (
                <li key={state}>
                  <span className="status" data-state={state}>
                    {state}
                  </span>
                </li>
              ))}
        </ul>
      </section>
      {!editing && subsystem.id === 'surveillance' && <CameraCoveragePreview />}
      {!editing && subsystem.id === 'lighting' && <LightingCircuitPreview />}
      {!editing && subsystem.id === 'power' && <AtsIconPreview />}
    </div>
  );
}
