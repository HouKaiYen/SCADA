import { useState } from 'react';
import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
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

const lightingKinds = [
  { kind: 'light', label: '燈具' },
  { kind: 'pointLight', label: '點燈' },
  { kind: 'areaLight', label: '區域照明' },
] as const;

type SwitchId = (typeof switches)[number]['id'];

export function LightingCircuitPreview() {
  const [selected, setSelected] = useState<SwitchId>('SW-01');
  const activeSwitch = switches.find(({ id }) => id === selected);
  const controlled = new Set<string>(activeSwitch?.circuits);

  return (
    <section
      className="panel wide lighting-preview"
      id="lighting-preview"
      aria-labelledby="lighting-preview-title"
    >
      <h2 id="lighting-preview-title">樓層照明控制範圍</h2>
      <ul className="icon-samples">
        {lightingKinds.flatMap(({ kind, label }) =>
          (['on', 'off'] as const).map((state) => (
            <li key={`${kind}-${state}`}>
              <EquipmentIcon kind={kind} state={state} />
              <span>
                {label}
                {state === 'on' ? '開啟' : '關閉'}
              </span>
            </li>
          )),
        )}
      </ul>
      <p>選取開關以查看控制範圍。這是迴路對照預覽。</p>
      <div className="lighting-preview__layout">
        <div className="lighting-preview__drawing">
          <svg
            viewBox="0 0 720 330"
            role="img"
            aria-labelledby="lighting-map-title lighting-map-description"
          >
            <title id="lighting-map-title">一樓照明迴路示意</title>
            <desc id="lighting-map-description">
              {activeSwitch?.name}控制
              {circuits
                .filter(({ id }) => controlled.has(id))
                .map(({ name }) => name)
                .join('、')}
              。
            </desc>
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
            {circuits.map((circuit) => (
              <g
                key={circuit.id}
                className="lighting-preview__circuit"
                data-active={controlled.has(circuit.id)}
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
                    <text x={circuit.x} y={circuit.y + 39} textAnchor="middle">
                      {circuit.id}
                    </text>
                  </>
                )}
              </g>
            ))}
          </svg>
          <p className="lighting-preview__legend">
            <span aria-hidden="true">▰</span> 區域照明{' '}
            <span aria-hidden="true">●</span> 點燈
          </p>
        </div>
        <div>
          <div
            className="lighting-preview__switches"
            role="group"
            aria-label="示範樓層開關"
          >
            {switches.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={selected === item.id}
                onClick={() => setSelected(item.id)}
              >
                {item.id} · {item.name}
              </button>
            ))}
          </div>
          <div aria-live="polite">
            <h3>控制的迴路與燈具</h3>
            <ul className="lighting-preview__controlled">
              {circuits
                .filter(({ id }) => controlled.has(id))
                .map(({ id, name, kind }) => (
                  <li key={id}>
                    <strong>{id}</strong> {name}{' '}
                    <small>{kind === 'area' ? '區域' : '點燈'}</small>
                  </li>
                ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
