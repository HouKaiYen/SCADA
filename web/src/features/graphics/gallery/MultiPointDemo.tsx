import { useState } from 'react';
import { FloorPlan } from '../../../shared/floor-plan/FloorPlan';
import {
  CommandSwitch,
  SetpointControl,
} from '../../../shared/floor-plan/controls';
import {
  useAcknowledgements,
  useSimulatedCommands,
} from '../../../shared/floor-plan/hooks';
import type {
  FloorDevice,
  FloorPoint,
  IconKind,
} from '../../../shared/floor-plan/types';
import { previewFloorImage } from '../devices/preview-floor';

type DemoDevice = {
  id: string;
  kind: IconKind;
  label: string;
  room: string;
  note: string;
  x: number;
  y: number;
  commandCode: string;
  feedbackCode?: string;
  canRun: boolean;
  points: (running: boolean) => FloorPoint[];
  setpoint?: { code: string; label: string; unit: string };
};

const demoDevices: DemoDevice[] = [
  {
    id: 'EF-01',
    kind: 'fan',
    label: '排風機',
    room: '3F 機房',
    note: '點位齊全：DI 回授、DI 故障、AI 電流',
    x: 22,
    y: 28,
    commandCode: 'DO-01',
    feedbackCode: 'DI-01',
    canRun: true,
    points: (running) => [
      {
        id: 'fault',
        code: 'DI-02',
        signal: 'DI',
        label: '故障',
        value: '正常',
        level: 'normal',
        kind: 'normal',
        state: 'normal',
      },
      {
        id: 'current',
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
    x: 72,
    y: 28,
    commandCode: 'DO-31',
    canRun: true,
    points: () => [
      {
        id: 'fault',
        code: 'DI-32',
        signal: 'DI',
        label: '故障',
        value: '正常',
        level: 'normal',
        kind: 'normal',
        state: 'normal',
      },
    ],
  },
  {
    id: 'P-01',
    kind: 'pump',
    label: '揚水泵',
    room: 'B1 泵浦間',
    note: '已跳脫；液位只有 DI 浮球，沒有 AI 液位計',
    x: 22,
    y: 70,
    commandCode: 'DO-11',
    feedbackCode: 'DI-11',
    canRun: false,
    points: () => [
      {
        id: 'trip',
        code: 'DI-12',
        signal: 'DI',
        label: '跳脫',
        value: '跳脫',
        level: 'alarm',
        kind: 'fault',
      },
      {
        id: 'low',
        code: 'DI-13',
        signal: 'DI',
        label: '低水位',
        value: '低水位',
        level: 'alarm',
        kind: 'waterLevel',
        state: 'water-low',
      },
      {
        id: 'overflow',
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
    x: 72,
    y: 70,
    commandCode: 'DO-21',
    feedbackCode: 'DI-21',
    canRun: true,
    points: (running) => [
      {
        id: 'supply',
        code: 'AI-22',
        signal: 'AI',
        label: '送風溫度',
        value: running ? '24.5 °C' : '—',
        level: 'normal',
        kind: 'temperature',
        state: 'normal',
      },
      {
        id: 'filter',
        code: 'DI-23',
        signal: 'DI',
        label: '濾網壓差',
        value: '堵塞',
        level: 'alarm',
        kind: 'filter',
      },
      {
        id: 'humidity',
        code: 'AI-24',
        signal: 'AI',
        label: '回風濕度',
        value: '離線',
        level: 'offline',
        kind: 'water',
      },
    ],
    setpoint: { code: 'AO-25', label: '溫度設定', unit: '°C' },
  },
];

const simulated = Object.fromEntries(
  demoDevices.map(({ id, canRun, feedbackCode }) => [
    id,
    { initial: canRun, canRun, hasFeedback: feedbackCode !== undefined },
  ]),
);

export function MultiPointDemo() {
  const commands = useSimulatedCommands(simulated);
  const acknowledgements = useAcknowledgements();
  const [setpoint, setSetpoint] = useState(24);

  const devices = demoDevices.map((demo): FloorDevice => {
    const { command, feedback, status } = commands.get(demo.id);
    const run: FloorPoint[] = demo.feedbackCode
      ? [
          {
            id: 'run',
            code: demo.feedbackCode,
            signal: 'DI',
            label: '運轉',
            value: feedback ? '運轉中' : '停止',
            level: status === 'mismatch' ? 'alarm' : 'normal',
            kind: demo.kind,
            state: feedback ? 'running' : 'stopped',
          },
        ]
      : [];
    return {
      id: demo.id,
      label: demo.label,
      kind: demo.kind,
      room: demo.room,
      x: demo.x,
      y: demo.y,
      primaryPointId: demo.feedbackCode ? 'run' : undefined,
      iconSource: 'device',
      points: acknowledgements.apply(
        [...run, ...demo.points(feedback)],
        `${demo.id}:`,
      ),
      controls: (
        <>
          <CommandSwitch
            label={`${demo.label} ${demo.id} 啟停`}
            code={demo.commandCode}
            command={command}
            feedback={feedback}
            status={status}
            onToggle={() => commands.toggle(demo.id)}
          />
          {demo.setpoint && (
            <SetpointControl
              label={demo.setpoint.label}
              code={demo.setpoint.code}
              unit={demo.setpoint.unit}
              value={setpoint}
              onChange={setSetpoint}
            />
          )}
        </>
      ),
    };
  });

  return (
    <section className="panel wide" id="multi-point-equipment-preview">
      <h2>多點位設備</h2>
      <p>
        一台設備只放一個標記。設備圖示依運轉回授顯示，故障不改變運轉圖示，只以警報框與記號提示；角標數字為異常點位數。卡片以圖示磚列出實際存在的點位，左上角標示訊號型別，滑鼠停留可看點位編號。
      </p>
      <p>
        示範：切換啟停後約 1.5
        秒回授跟上。揚水泵已跳脫，啟動後回授不會跟上，會顯示「指令/回授不符」。
      </p>
      <div className="gallery-plan-layout">
        <FloorPlan
          image={previewFloorImage()}
          devices={devices}
          onAcknowledge={(device, point) =>
            acknowledgements.acknowledge(`${device.id}:${point.id}`)
          }
        />
        <dl className="gallery-scenarios">
          {demoDevices.map(({ id, label, note }) => (
            <div key={id}>
              <dt>
                {label} {id}
              </dt>
              <dd>{note}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
