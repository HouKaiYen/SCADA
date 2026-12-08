import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  EquipmentIcon,
  isEquipmentAlarmState,
} from '../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../shared/ui/PointStatusBadge';
import { PreviewIntercomCard } from '../intercom/PreviewIntercomCard';
import { FloorPlanIconPreview } from './gallery/FloorPlanIconPreview';
import { LightingCircuitPreview } from './gallery/LightingCircuitPreview';
import { getPreviewPowerPoints } from './preview-power-points';
import {
  defaultSecurityArming,
  getPreviewSecurityPoints,
  SecurityArmingSwitch,
  securityDetectors,
  securityLegend,
  type SecurityArming,
} from './preview-security-points';
import {
  getHvacLinkageFeedback,
  PreviewHvacEnvironment,
  type HvacLinkage,
} from './PreviewHvacEnvironment';
import previewFloor from './preview-floor-3-12f.png';
import type { PreviewSubsystem } from '../subsystems/preview-subsystems';
import './gallery/scada-icon-catalog.css';
import './preview-graphics.css';

const floors = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

function GraphicLegendIcon({
  alarm: isAlarm,
  disarmed,
  ...icon
}: Required<ComponentProps<typeof EquipmentIcon>> & {
  alarm?: boolean;
  disarmed?: boolean;
}) {
  const alarm =
    (isAlarm ?? isEquipmentAlarmState(icon.state))
      ? 'unacknowledged'
      : undefined;
  const badge = icon.state === 'offline' ? 'offline' : alarm;

  return (
    <span
      className="icon-catalog__marker"
      data-point-alarm={alarm}
      data-disarmed={disarmed || undefined}
    >
      <EquipmentIcon {...icon} />
      {badge && <PointStatusBadge state={badge} />}
    </span>
  );
}

function GraphicFloorRail({
  floor,
  onSelect,
}: {
  floor: number;
  onSelect: (floor: number) => void;
}) {
  return (
    <nav className="graphic-floor-rail" aria-label="樓層">
      <h2>樓層</h2>
      <ul>
        {[...floors].reverse().map((level) => (
          <li key={level}>
            <button
              type="button"
              aria-pressed={floor === level}
              onClick={() => onSelect(level)}
            >
              {level}F
            </button>
          </li>
        ))}
      </ul>
    </nav>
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
  const isFan = subsystem.id === 'ventilation';
  const [fanFaultByFloor, setFanFaultByFloor] = useState<
    Partial<Record<number, boolean>>
  >({});
  const fanFault = isFan ? (fanFaultByFloor[floor] ?? false) : undefined;
  const [fanCommandByFloor, setFanCommandByFloor] = useState<
    Partial<Record<number, boolean>>
  >({});
  const fanCommand = fanCommandByFloor[floor] ?? true;
  const fanRunning = !showAlternate;
  const canControlFan = isFan && !editing;
  const [linkageByFloor, setLinkageByFloor] = useState<
    Partial<Record<number, HvacLinkage>>
  >({});
  const linkage = linkageByFloor[floor];
  const reading = showAlternate ? subsystem.alternate : subsystem;
  const [armingByFloor, setArmingByFloor] = useState<
    Partial<Record<number, SecurityArming>>
  >({});
  const arming = armingByFloor[floor] ?? defaultSecurityArming;
  const powerPoints =
    subsystem.id === 'power'
      ? getPreviewPowerPoints(floor, position, showAlternate)
      : null;
  function toggleArming(detector: keyof SecurityArming) {
    setArmingByFloor((current) => {
      const floorArming = current[floor] ?? defaultSecurityArming;
      return {
        ...current,
        [floor]: { ...floorArming, [detector]: !floorArming[detector] },
      };
    });
  }
  const canArmSecurity = !editing && subsystem.id === 'safety';
  const securityPoints =
    subsystem.id === 'safety'
      ? getPreviewSecurityPoints(
          floor,
          showAlternate,
          arming,
          toggleArming,
          !editing,
        )
      : null;
  const multiPoints = powerPoints ?? securityPoints;

  function toggleReading() {
    setAlternateByFloor((current) => ({
      ...current,
      [floor]: !current[floor],
    }));
  }

  function selectFloor(selectedFloor: number) {
    setFloor(selectedFloor);
    setPosition(readPosition(selectedFloor));
    setSaved(false);
  }

  function withFloorRail(className: string, children: ReactNode) {
    return (
      <div className={`graphic-workbench ${className}`}>
        <GraphicFloorRail floor={floor} onSelect={selectFloor} />
        <div className="graphic-workbench__main">{children}</div>
      </div>
    );
  }

  if (!editing && subsystem.id === 'lighting') {
    return withFloorRail(
      'lighting-graphic-page',
      <LightingCircuitPreview floor={floor} />,
    );
  }

  if (!editing && subsystem.id === 'intercom') {
    return withFloorRail(
      'graphic-workbench--intercom',
      <div className="panel">
        <PreviewIntercomCard floor={floor} />
      </div>,
    );
  }

  return withFloorRail(
    'graphic-workbench--plan',
    <div className="graphic-board">
      <div className="graphic-toolbar">
        {!editing && isFan && (
          <div
            className="graphic-feedback-controls"
            role="group"
            aria-label="風機模擬回饋"
          >
            <button
              type="button"
              role="switch"
              aria-label="模擬運轉 DI"
              aria-checked={fanRunning}
              onClick={toggleReading}
            >
              運轉 DI {showAlternate ? '0' : '1'} · {reading.unit}
            </button>
            <button
              type="button"
              role="switch"
              aria-label="模擬故障 DI"
              aria-checked={fanFault}
              onClick={() =>
                setFanFaultByFloor((current) => ({
                  ...current,
                  [floor]: !current[floor],
                }))
              }
            >
              故障 DI {fanFault ? '1 · 故障' : '0 · 無故障'}
            </button>
          </div>
        )}
        {!editing && !canControlHvac && !isFan && (
          <div>
            <button
              type="button"
              aria-pressed={showAlternate}
              onClick={toggleReading}
            >
              切換模擬狀態
            </button>
          </div>
        )}
        <details className="graphic-legend">
          <summary>本頁圖例</summary>
          <div className="panel graphic-legend__card">
            <ul className="legend">
              {(
                powerPoints?.map(({ kind, state, alarm, label }) => ({
                  kind,
                  state,
                  alarm,
                  label,
                })) ??
                (securityPoints && securityLegend) ??
                (isFan
                  ? ([
                      { kind: 'fan', state: 'running', label: '運轉中' },
                      { kind: 'fan', state: 'stopped', label: '停止' },
                      { kind: 'normal', state: 'normal', label: '無故障' },
                      { kind: 'fault', state: 'fault', label: '通用設備故障' },
                    ] as const)
                  : [
                      { ...subsystem.icon, label: subsystem.unit },
                      {
                        ...subsystem.alternate.icon,
                        label: subsystem.alternate.unit,
                      },
                    ])
              ).map(({ label, ...icon }) => (
                <li className="graphic-legend-item" key={label}>
                  <GraphicLegendIcon {...icon} />
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          </div>
        </details>
      </div>
      <div className="graphic-board__body">
        <div className="graphic-stage">
          <FloorPlanIconPreview
            scope={
              canControlHvac
                ? String(floor)
                : `${floor}-${fanFault ?? showAlternate}`
            }
            isGallery={false}
            background={previewFloor}
            points={
              multiPoints ?? [
                {
                  ...reading.icon,
                  id: subsystem.id,
                  displayId: `${floor}F-${subsystem.id}`,
                  label: subsystem.asset,
                  room: `${floor} 樓`,
                  status: isFan ? reading.unit : reading.state,
                  reading: isFan
                    ? `運轉 DI ${Number(fanRunning)}`
                    : reading.unit,
                  position,
                  control: canControlHvac ? (
                    <button
                      type="button"
                      className="graphic-equipment-switch"
                      role="switch"
                      aria-label="空調啟停"
                      aria-checked={showAlternate}
                      disabled={linkage?.enabled}
                      onClick={toggleReading}
                    >
                      <EquipmentIcon
                        kind="switch"
                        state={showAlternate ? 'on' : 'off'}
                      />
                      {linkage?.enabled
                        ? '自動連動中'
                        : showAlternate
                          ? '開啟'
                          : '關閉'}
                    </button>
                  ) : canControlFan ? (
                    <>
                      <button
                        type="button"
                        className="graphic-equipment-switch"
                        role="switch"
                        aria-label="風機啟停控制"
                        aria-checked={fanCommand}
                        onClick={() =>
                          setFanCommandByFloor((current) => ({
                            ...current,
                            [floor]: !(current[floor] ?? true),
                          }))
                        }
                      >
                        <EquipmentIcon
                          kind="switch"
                          state={fanCommand ? 'on' : 'off'}
                        />
                        風機啟停
                      </button>
                      <small aria-live="polite">
                        {fanCommand !== fanRunning && '等待運轉回饋'}
                      </small>
                    </>
                  ) : undefined,
                },
                ...(isFan
                  ? [
                      {
                        kind: fanFault ? 'fault' : 'normal',
                        state: fanFault ? 'fault' : 'normal',
                        id: `${subsystem.id}-fault`,
                        displayId: `${floor}F-${subsystem.id}-fault`,
                        label: `${subsystem.asset}故障狀態`,
                        room: `${floor} 樓`,
                        status: fanFault ? '故障' : '無故障',
                        reading: `故障 DI ${Number(fanFault)}`,
                        position,
                        verticalPosition: 62,
                      } as const,
                    ]
                  : []),
              ]
            }
          />
        </div>
        {(canControlHvac || canArmSecurity || editing) && (
          <div className="graphic-side">
            {canArmSecurity && (
              <section className="panel security-arming">
                <h2>警報開關</h2>
                <p>開關關閉時，偵測器仍回報狀態，但不發警報。</p>
                <ul>
                  {securityDetectors.map((detector) => {
                    const point = securityPoints?.find(
                      ({ id }) => id === detector.id,
                    );
                    return (
                      <li key={detector.key}>
                        <span
                          className="icon-catalog__marker"
                          data-disarmed={point?.disarmed || undefined}
                        >
                          <EquipmentIcon
                            kind={detector.kind}
                            state={point?.state}
                          />
                        </span>
                        <span>
                          <strong>{detector.label}</strong>
                          <small>
                            {floor}F-{detector.code} · {point?.status}
                          </small>
                        </span>
                        <SecurityArmingSwitch
                          detector={detector}
                          armed={arming[detector.key]}
                          onToggle={() => toggleArming(detector.key)}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {canControlHvac && (
              <PreviewHvacEnvironment
                floor={floor}
                linkage={linkage}
                onApply={(settings) => {
                  setLinkageByFloor((current) => ({
                    ...current,
                    [floor]: settings,
                  }));
                  setAlternateByFloor((current) => ({
                    ...current,
                    [floor]: getHvacLinkageFeedback(
                      floor,
                      settings,
                      current[floor] ?? false,
                    ),
                  }));
                }}
              />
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
          </div>
        )}
      </div>
    </div>,
  );
}
