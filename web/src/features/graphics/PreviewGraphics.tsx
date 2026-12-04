import { useState, type ComponentProps } from 'react';
import {
  EquipmentIcon,
  isEquipmentAlarmState,
} from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';
import { FloorPlanIconPreview } from './gallery/FloorPlanIconPreview';
import { getPreviewPowerPoints } from './preview-power-points';
import previewFloor from './preview-floor-3-12f.png';
import type { PreviewSubsystem } from '../subsystems/preview-subsystems';
import './gallery/scada-icon-catalog.css';
import './preview-graphics.css';

const floors = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const previewHvacReadings: Partial<
  Record<number, { temperature?: number; humidity?: number }>
> = {
  3: { temperature: 24.6, humidity: 56 },
  4: { temperature: 25.1 },
  5: { humidity: 61 },
};

function GraphicLegendIcon({
  alarm: isAlarm,
  ...icon
}: Required<ComponentProps<typeof EquipmentIcon>> & { alarm?: boolean }) {
  const alarm =
    (isAlarm ?? isEquipmentAlarmState(icon.state))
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
  const baseKey = 'scada-preview-position-' + subsystem.id;
  const [floor, setFloor] = useState<number>(floors[0]);
  const key = `${baseKey}-${floor}F`;
  function readPosition(selectedFloor: number) {
    return Number(
      localStorage.getItem(`${baseKey}-${selectedFloor}F`) ??
        localStorage.getItem(baseKey) ??
        50,
    );
  }
  const [position, setPosition] = useState(() => readPosition(floors[0]));
  const [saved, setSaved] = useState(false);
  const [alternateByFloor, setAlternateByFloor] = useState<
    Record<number, boolean>
  >({});
  const showAlternate = alternateByFloor[floor] ?? false;
  const canControlHvac = !editing && subsystem.id === 'hvac';
  const environment =
    subsystem.id === 'hvac' ? previewHvacReadings[floor] : undefined;
  const reading = showAlternate ? subsystem.alternate : subsystem;
  const powerPoints =
    subsystem.id === 'power'
      ? getPreviewPowerPoints(floor, position, showAlternate)
      : null;

  function toggleReading() {
    setAlternateByFloor((current) => ({
      ...current,
      [floor]: !current[floor],
    }));
  }

  return (
    <div className="overview">
      <div className="wide graphic-floor-picker">
        <label htmlFor="graphic-floor">樓層</label>
        <select
          id="graphic-floor"
          value={floor}
          onChange={(event) => {
            const selectedFloor = Number(event.currentTarget.value);
            setFloor(selectedFloor);
            setPosition(readPosition(selectedFloor));
            setSaved(false);
          }}
        >
          {floors.map((level) => (
            <option key={level} value={level}>
              {level} 樓
            </option>
          ))}
        </select>
      </div>
      <FloorPlanIconPreview
        key={canControlHvac ? floor : `${floor}-${showAlternate}`}
        isGallery={false}
        background={previewFloor}
        points={
          powerPoints ?? [
            {
              ...reading.icon,
              id: `${floor}F-${subsystem.id}`,
              label: subsystem.asset,
              room: `${floor} 樓`,
              status: reading.state,
              reading: reading.unit,
              measurements: environment
                ? [
                    ...(environment.temperature !== undefined
                      ? [
                          {
                            label: '溫度',
                            value: `${environment.temperature} °C`,
                          },
                        ]
                      : []),
                    ...(environment.humidity !== undefined
                      ? [
                          {
                            label: '濕度',
                            value: `${environment.humidity}% RH`,
                          },
                        ]
                      : []),
                  ]
                : undefined,
              position,
              control: canControlHvac ? (
                <button
                  type="button"
                  className="graphic-equipment-switch"
                  role="switch"
                  aria-label="空調啟停"
                  aria-checked={showAlternate}
                  onClick={toggleReading}
                >
                  <EquipmentIcon
                    kind="switch"
                    state={showAlternate ? 'on' : 'off'}
                  />
                  {showAlternate ? '開啟' : '關閉'}
                </button>
              ) : undefined,
            },
          ]
        }
      />
      {!editing && !canControlHvac && (
        <div className="wide">
          <button
            type="button"
            aria-pressed={showAlternate}
            onClick={toggleReading}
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
          {(
            powerPoints?.map(({ kind, state, alarm, label }) => ({
              kind,
              state,
              alarm,
              label,
            })) ?? [
              { ...subsystem.icon, label: subsystem.unit },
              { ...subsystem.alternate.icon, label: subsystem.alternate.unit },
            ]
          ).map(({ label, ...icon }) => (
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
