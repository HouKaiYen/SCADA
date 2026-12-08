import { useState } from 'react';
import { EquipmentIcon } from '../../../shared/ui/EquipmentIcon';
import previewFloor from '../devices/preview-floor-3-12f.png';
import './lighting-circuit-preview.css';

const circuits = [
  {
    id: 'L-01',
    name: '梯廳主照明',
    kind: 'area',
    outline: '96,62 256,62 256,142 96,142',
  },
  { id: 'L-02', name: '梯廳入口筒燈', kind: 'point', x: 304, y: 104 },
  {
    id: 'L-03',
    name: '走廊照明',
    kind: 'area',
    outline: '96,226 626,226 626,282 406,282 406,264 96,264',
  },
  { id: 'L-04', name: '設備間工作燈', kind: 'point', x: 558, y: 112 },
] as const;

const switches = [
  { id: 'SW-01', name: '梯廳開關', circuits: ['L-01', 'L-02'] },
  { id: 'SW-02', name: '走廊開關', circuits: ['L-03'] },
  { id: 'SW-03', name: '設備間開關', circuits: ['L-04'] },
] as const;

type SwitchId = (typeof switches)[number]['id'];
type SwitchStates = Record<SwitchId, boolean>;

const initialSwitches: SwitchStates = {
  'SW-01': true,
  'SW-02': false,
  'SW-03': false,
};

export function LightingCircuitPreview({ floor }: { floor?: number }) {
  const floorKey = floor ?? 1;
  const [enabledByFloor, setEnabledByFloor] = useState<
    Partial<Record<number, SwitchStates>>
  >({});
  const enabled = enabledByFloor[floorKey] ?? initialSwitches;
  const [hovered, setHovered] = useState<SwitchId>();
  const [focused, setFocused] = useState<SwitchId>();
  const [touchPreview, setTouchPreview] = useState<SwitchId>();
  const [previousFloor, setPreviousFloor] = useState(floorKey);
  if (previousFloor !== floorKey) {
    setPreviousFloor(floorKey);
    setHovered(undefined);
    setFocused(undefined);
    setTouchPreview(undefined);
  }
  const previewed = hovered ?? focused ?? touchPreview;
  const activeSwitch = switches.find(({ id }) => id === previewed);
  const controlled = new Set<string>(activeSwitch?.circuits);
  const lit = new Set(
    switches
      .filter(({ id }) => enabled[id])
      .flatMap<string>(({ circuits }) => circuits),
  );
  const controlledCircuits = circuits.filter(({ id }) => controlled.has(id));

  return (
    <section
      className={
        floor === undefined
          ? 'panel wide lighting-preview'
          : 'panel wide lighting-preview lighting-preview--primary'
      }
      id="lighting-preview"
      aria-labelledby="lighting-preview-title"
    >
      <h2 id="lighting-preview-title">樓層照明控制範圍</h2>
      <p>滑過卡片可查看控制範圍，點選開關可切換示範燈光。</p>
      <div className="lighting-preview__layout">
        <div className="lighting-preview__drawing">
          <svg
            viewBox={floor === undefined ? '0 0 720 330' : '0 0 1515 1080'}
            role="img"
            aria-labelledby="lighting-map-title lighting-map-description"
          >
            <title id="lighting-map-title">
              {`${floor === undefined ? '一樓' : `${floor} 樓`}照明迴路示意`}
            </title>
            <desc id="lighting-map-description">
              {activeSwitch
                ? `${activeSwitch.name}控制${controlledCircuits.map(({ name }) => name).join('、')}。`
                : '黃色表示已開啟的照明。藍框表示正在查看的控制範圍。'}
            </desc>
            {floor === undefined ? (
              <>
                <rect
                  className="lighting-preview__floor"
                  x="50"
                  y="30"
                  width="620"
                  height="270"
                  rx="3"
                />
                <path
                  className="lighting-preview__wall"
                  d="M50 192h120m52 0h265m54 0h129M400 30v162"
                />
                <text className="lighting-preview__room-name" x="72" y="56">
                  梯廳
                </text>
                <text className="lighting-preview__room-name" x="424" y="56">
                  設備間
                </text>
                <text className="lighting-preview__room-name" x="72" y="216">
                  走廊
                </text>
              </>
            ) : (
              <image href={previewFloor} width={1515} height={1080} />
            )}
            <g
              transform={
                floor === undefined
                  ? undefined
                  : 'translate(305 280) scale(1.3)'
              }
            >
              {circuits.map((circuit) => (
                <g
                  key={circuit.id}
                  className="lighting-preview__circuit"
                  data-previewed={controlled.has(circuit.id)}
                  data-lit={lit.has(circuit.id)}
                >
                  {circuit.kind === 'area' ? (
                    <>
                      <polygon points={circuit.outline} />
                      <text
                        x={circuit.id === 'L-01' ? 176 : 350}
                        y={circuit.id === 'L-01' ? 111 : 252}
                        textAnchor="middle"
                      >
                        {circuit.id}
                      </text>
                    </>
                  ) : (
                    <>
                      <circle cx={circuit.x} cy={circuit.y} r="16" />
                      <text
                        x={circuit.x}
                        y={circuit.y + 39}
                        textAnchor="middle"
                      >
                        {circuit.id}
                      </text>
                    </>
                  )}
                </g>
              ))}
            </g>
          </svg>
          <p className="lighting-preview__legend">
            <span aria-hidden="true">▰</span> 區域照明{' '}
            <span aria-hidden="true">●</span> 點燈
            <span
              className="lighting-preview__legend-lit"
              aria-hidden="true"
            />{' '}
            已開啟
            <span
              className="lighting-preview__legend-range"
              aria-hidden="true"
            />{' '}
            控制範圍
          </p>
        </div>
        <div>
          <h3 className="lighting-preview__controls-title">照明控制</h3>
          <div
            className="lighting-preview__switches"
            role="group"
            aria-label="照明控制開關"
          >
            {switches.map(({ id, name }) => (
              <div
                className="lighting-preview__switch-row"
                data-previewed={previewed === id}
                key={id}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setHovered(id);
                }}
                onPointerLeave={(event) => {
                  if (event.pointerType === 'mouse') setHovered(undefined);
                }}
                onPointerDown={(event) => {
                  if (event.pointerType === 'touch') setTouchPreview(id);
                }}
              >
                <div>
                  <strong>{name}</strong>
                  <small>{id}</small>
                </div>
                <button
                  type="button"
                  className="lighting-preview__toggle"
                  role="switch"
                  aria-checked={enabled[id]}
                  aria-label={name}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(':focus-visible'))
                      setFocused(id);
                  }}
                  onBlur={() => setFocused(undefined)}
                  onClick={() =>
                    setEnabledByFloor((current) => ({
                      ...current,
                      [floorKey]: {
                        ...(current[floorKey] ?? initialSwitches),
                        [id]: !(current[floorKey] ?? initialSwitches)[id],
                      },
                    }))
                  }
                >
                  <EquipmentIcon
                    kind="switch"
                    state={enabled[id] ? 'on' : 'off'}
                  />
                  <span>{enabled[id] ? '開啟' : '關閉'}</span>
                </button>
              </div>
            ))}
          </div>
          {floor === undefined && activeSwitch && (
            <div aria-live="polite">
              <h3>{activeSwitch.name}控制範圍</h3>
              <ul className="lighting-preview__controlled">
                {controlledCircuits.map(({ id, name, kind }) => (
                  <li key={id}>
                    <strong>{id}</strong> {name}{' '}
                    <small>{kind === 'area' ? '區域' : '點燈'}</small>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
