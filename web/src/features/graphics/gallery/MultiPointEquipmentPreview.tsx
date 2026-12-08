import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { EquipmentIcon } from '../../../shared/ui/EquipmentIcon';
import { PointStatusBadge } from '../../../shared/ui/PointStatusBadge';
import './floor-plan-preview.css';
import './multi-point-equipment-preview.css';

type Icon = Required<ComponentProps<typeof EquipmentIcon>>;
type PointLevel = 'normal' | 'alarm' | 'offline';
type SignalType = 'DI' | 'AI';

type EquipmentPoint = {
  code: string;
  signal: SignalType;
  label: string;
  value: string;
  level: PointLevel;
  kind: Icon['kind'];
  state?: Icon['state'];
};

type DemoDevice = {
  id: string;
  kind: Icon['kind'];
  label: string;
  room: string;
  note: string;
  commandCode: string;
  feedbackCode?: string;
  canRun: boolean;
  points: (running: boolean) => EquipmentPoint[];
  setpoint?: { code: string; label: string; unit: string; initial: number };
};

const feedbackDelayMs = 1500;
const setpointStep = 0.5;

const demoDevices: DemoDevice[] = [
  {
    id: 'EF-01',
    kind: 'fan',
    label: '排風機',
    room: '3F 機房',
    note: '點位齊全：DI 回授、DI 故障、AI 電流',
    commandCode: 'DO-01',
    feedbackCode: 'DI-01',
    canRun: true,
    points: (running) => [
      {
        code: 'DI-02',
        signal: 'DI',
        label: '故障',
        value: '正常',
        level: 'normal',
        kind: 'fault',
        state: 'stopped',
      },
      {
        code: 'AI-03',
        signal: 'AI',
        label: '電流',
        value: running ? '12.4 A' : '0.0 A',
        level: 'normal',
        kind: 'power',
        state: 'normal',
      },
    ],
  },
  {
    id: 'EF-02',
    kind: 'fan',
    label: '排風機',
    room: '4F 機房',
    note: '只有 DO 啟停與 DI 故障，沒有運轉回授',
    commandCode: 'DO-31',
    canRun: true,
    points: () => [
      {
        code: 'DI-32',
        signal: 'DI',
        label: '故障',
        value: '正常',
        level: 'normal',
        kind: 'fault',
        state: 'stopped',
      },
    ],
  },
  {
    id: 'P-01',
    kind: 'pump',
    label: '揚水泵',
    room: 'B1 泵浦間',
    note: '液位只有 DI 浮球，沒有 AI 液位計',
    commandCode: 'DO-11',
    feedbackCode: 'DI-11',
    canRun: false,
    points: () => [
      {
        code: 'DI-12',
        signal: 'DI',
        label: '跳脫',
        value: '跳脫',
        level: 'alarm',
        kind: 'fault',
      },
      {
        code: 'DI-13',
        signal: 'DI',
        label: '低水位',
        value: '低水位',
        level: 'alarm',
        kind: 'waterLevel',
        state: 'water-low',
      },
      {
        code: 'DI-14',
        signal: 'DI',
        label: '溢流',
        value: '正常',
        level: 'normal',
        kind: 'waterLevel',
        state: 'water-normal',
      },
    ],
  },
  {
    id: 'AHU-01',
    kind: 'acSwitch',
    label: '空調箱',
    room: '5F 空調機房',
    note: '濾網為 DI 壓差開關；溫度為 AI；濕度離線',
    commandCode: 'DO-21',
    feedbackCode: 'DI-21',
    canRun: true,
    points: (running) => [
      {
        code: 'AI-22',
        signal: 'AI',
        label: '送風溫度',
        value: running ? '24.5 °C' : '—',
        level: 'normal',
        kind: 'temperature',
        state: 'normal',
      },
      {
        code: 'DI-23',
        signal: 'DI',
        label: '濾網壓差',
        value: '堵塞',
        level: 'alarm',
        kind: 'filter',
      },
      {
        code: 'AI-24',
        signal: 'AI',
        label: '回風濕度',
        value: '離線',
        level: 'offline',
        kind: 'water',
      },
    ],
    setpoint: { code: 'AO-25', label: '溫度設定', unit: '°C', initial: 24 },
  },
];

function pointIconState(point: EquipmentPoint): Icon['state'] {
  if (point.level === 'offline') return 'offline';
  if (point.level === 'alarm') return point.state ?? 'fault';
  return point.state ?? 'normal';
}

function PointTile({ point }: { point: EquipmentPoint }) {
  return (
    <li
      className="multi-point__tile"
      data-level={point.level}
      title={`${point.label} ${point.code}`}
    >
      <span className="multi-point__tile-icon">
        <EquipmentIcon kind={point.kind} state={pointIconState(point)} />
        {point.level !== 'normal' && (
          <PointStatusBadge
            state={point.level === 'alarm' ? 'unacknowledged' : 'offline'}
          />
        )}
      </span>
      <strong>{point.value}</strong>
      <small>{point.label}</small>
      <span className="multi-point__signal">{point.signal}</span>
    </li>
  );
}

function MultiPointDevice({ device }: { device: DemoDevice }) {
  const cardId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const open = pinned || hovered || focused;
  const [command, setCommand] = useState(device.canRun);
  const [feedback, setFeedback] = useState(device.canRun);
  const [waiting, setWaiting] = useState(false);
  const [setpoint, setSetpoint] = useState(device.setpoint?.initial ?? 0);
  const timer = useRef<number>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) return;
    function close() {
      setPinned(false);
      setHovered(false);
      setFocused(false);
    }
    function dismissOutside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) close();
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      root.current
        ?.querySelector<HTMLButtonElement>('.floor-marker__button')
        ?.focus();
      close();
    }
    window.addEventListener('pointerdown', dismissOutside);
    window.addEventListener('keydown', dismissOnEscape);
    return () => {
      window.removeEventListener('pointerdown', dismissOutside);
      window.removeEventListener('keydown', dismissOnEscape);
    };
  }, [open]);

  function toggleRun() {
    const next = !command;
    setCommand(next);
    setWaiting(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setWaiting(false);
      setFeedback(next && device.canRun);
    }, feedbackDelayMs);
  }

  const hasFeedback = device.feedbackCode !== undefined;
  const mismatch = hasFeedback && !waiting && command !== feedback;
  const points: EquipmentPoint[] = [
    ...(device.feedbackCode
      ? [
          {
            code: device.feedbackCode,
            signal: 'DI' as const,
            label: '運轉',
            value: feedback ? '運轉中' : '停止',
            level: mismatch ? ('alarm' as const) : ('normal' as const),
            kind: device.kind,
            state: feedback ? ('running' as const) : ('stopped' as const),
          },
        ]
      : []),
    ...device.points(feedback),
  ];
  const alarms = points.filter((point) => point.level === 'alarm').length;
  const offline = points.filter((point) => point.level === 'offline').length;
  const abnormal = alarms + offline;
  const markerState = alarms
    ? 'fault'
    : offline
      ? 'offline'
      : hasFeedback && feedback
        ? 'running'
        : 'stopped';
  const summary = alarms
    ? `${alarms} 個點位警報`
    : offline
      ? `${offline} 個點位離線`
      : !hasFeedback
        ? '無運轉回授'
        : feedback
          ? '運轉中'
          : '停止';
  const feedbackText = !hasFeedback
    ? `指令：${command ? '啟動' : '停止'}（無回授點位）`
    : waiting
      ? '等待回授…'
      : mismatch
        ? '指令/回授不符'
        : feedback
          ? '運轉中'
          : '停止';

  return (
    <div className="floor-plan__room multi-point__room">
      <span className="floor-plan__room-name">{device.room}</span>
      <div
        className="floor-marker multi-point__marker"
        data-open={open}
        data-pinned={pinned}
        ref={root}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') setHovered(true);
        }}
        onPointerLeave={() => setHovered(false)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
      >
        <button
          type="button"
          className="floor-marker__button"
          aria-label={`${device.label} ${device.id}，${summary}`}
          aria-expanded={open}
          aria-controls={cardId}
          data-point-alarm={alarms ? 'unacknowledged' : undefined}
          onFocus={(event) => {
            if (event.currentTarget.matches(':focus-visible')) setFocused(true);
          }}
          onClick={() => {
            const next = !pinned;
            setPinned(next);
            setFocused(false);
            if (!next) setHovered(false);
          }}
        >
          <EquipmentIcon kind={device.kind} state={markerState} />
          {abnormal > 1 ? (
            <span
              className="point-status-badge multi-point__count"
              data-status={alarms ? 'unacknowledged' : 'offline'}
              aria-hidden="true"
            >
              {abnormal}
            </span>
          ) : alarms ? (
            <PointStatusBadge state="unacknowledged" />
          ) : offline ? (
            <PointStatusBadge state="offline" />
          ) : null}
        </button>
        <span className="multi-point__marker-label">{device.id}</span>

        <div
          className="multi-point__card"
          id={cardId}
          aria-hidden={!open}
          aria-label={`${device.label} ${device.id}`}
          role="group"
        >
          <header>
            <strong>{device.label}</strong>
            <small>{device.id}</small>
          </header>
          <ul className="multi-point__tiles">
            {points.map((point) => (
              <PointTile key={point.code} point={point} />
            ))}
          </ul>
          <div className="multi-point__controls">
            <button
              type="button"
              className="multi-point__control"
              role="switch"
              aria-checked={command}
              aria-label={`${device.label} 啟停 ${device.commandCode}`}
              title={`啟停 ${device.commandCode}`}
              onClick={toggleRun}
            >
              <EquipmentIcon kind="switch" state={command ? 'on' : 'off'} />
              <span>{command ? '啟動' : '停止'}</span>
            </button>
            <span
              className="multi-point__feedback"
              data-mismatch={mismatch}
              data-waiting={waiting}
              aria-live="polite"
            >
              {hasFeedback ? `回授：${feedbackText}` : feedbackText}
            </span>
            {device.setpoint && (
              <div
                className="multi-point__setpoint"
                title={`${device.setpoint.label} ${device.setpoint.code}`}
              >
                <EquipmentIcon kind="temperature" state="normal" />
                <button
                  type="button"
                  aria-label={`${device.setpoint.label}降低`}
                  onClick={() => setSetpoint((value) => value - setpointStep)}
                >
                  −
                </button>
                <output aria-live="polite">
                  {setpoint.toFixed(1)} {device.setpoint.unit}
                </output>
                <button
                  type="button"
                  aria-label={`${device.setpoint.label}提高`}
                  onClick={() => setSetpoint((value) => value + setpointStep)}
                >
                  +
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      <small className="multi-point__note">{device.note}</small>
    </div>
  );
}

export function MultiPointEquipmentPreview() {
  return (
    <section className="panel wide" id="multi-point-equipment-preview">
      <h2>多點位設備</h2>
      <p>
        一台設備只放一個標記，顏色取最嚴重的點位狀態，角標數字為異常點位數。滑鼠移到標記上展開卡片，移開收起；點選標記可固定卡片，再點一次或點空白處收起，Esc
        亦可收起。各點位以圖示顯示，滑鼠停留可看點位編號。
      </p>
      <p>
        同一種角色可能接 DI 或
        AI，也可能沒有這個點位，卡片只顯示實際存在的點位，右下角標示訊號型別。
      </p>
      <p>
        示範：切換啟停後約 1.5
        秒回授跟上。揚水泵已跳脫，啟動後回授不會跟上，會顯示「指令/回授不符」。
      </p>
      <div className="floor-plan multi-point__plan">
        {demoDevices.map((device) => (
          <MultiPointDevice key={device.id} device={device} />
        ))}
      </div>
    </section>
  );
}
