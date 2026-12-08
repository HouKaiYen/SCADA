import { useState } from 'react';
import { FloorPlan } from '../../../shared/floor-plan/FloorPlan';
import { useAcknowledgements } from '../../../shared/floor-plan/hooks';
import { defaultMarkerBaseSize } from '../../../shared/floor-plan/marker-scale';
import { previewFloorImage } from '../devices/preview-floor';
import { sensorDevice, type SensorInput } from '../devices/sensor-device';

const sensors: SensorInput[] = [
  {
    id: 'DOOR-01',
    label: '大門',
    room: '入口',
    kind: 'door',
    state: 'stopped',
    status: '關閉',
    signal: 'DI',
    x: 18,
    y: 22,
  },
  {
    id: 'IC-01',
    label: '對講機',
    room: '梯廳',
    kind: 'sos',
    state: 'fault',
    status: '緊急求救',
    signal: 'DI',
    x: 38,
    y: 22,
  },
  {
    id: 'TK-01',
    label: '水箱蓋',
    room: '設備間',
    kind: 'tankHatch',
    state: 'stopped',
    status: '開啟',
    signal: 'DI',
    x: 58,
    y: 22,
  },
  {
    id: 'PIR-01',
    label: '紅外線',
    room: '走廊',
    kind: 'infrared',
    state: 'offline',
    status: '離線',
    signal: 'DI',
    x: 80,
    y: 22,
  },
  {
    id: 'V-01',
    label: '電壓',
    room: '配電室',
    kind: 'voltage',
    state: 'normal',
    status: '正常',
    reading: '220 V',
    signal: 'AI',
    x: 18,
    y: 48,
  },
  {
    id: 'CO-01',
    label: '一氧化碳',
    room: '停車區',
    kind: 'carbonMonoxide',
    state: 'fault',
    status: '一氧化碳警報',
    reading: '62 ppm',
    signal: 'AI',
    x: 38,
    y: 48,
  },
  {
    id: 'GAS-01',
    label: '瓦斯偵測器',
    room: '廚房',
    kind: 'gasLeak',
    state: 'fault',
    status: '瓦斯外洩警報',
    signal: 'DI',
    x: 58,
    y: 48,
  },
  {
    id: 'WL-01',
    label: '漏水感知器',
    room: '管道間',
    kind: 'waterLeak',
    state: 'fault',
    status: '漏水警報',
    signal: 'DI',
    x: 80,
    y: 48,
  },
  {
    id: 'HORN-01',
    label: '警報喇叭',
    room: '警衛室',
    kind: 'alarmHorn',
    state: 'sounding',
    status: '鳴響中',
    signal: 'DO',
    x: 28,
    y: 76,
  },
  {
    id: 'FL-01',
    label: '淹水感知器',
    room: '地下室',
    kind: 'flood',
    state: 'flood-detected',
    status: '淹水警報',
    signal: 'DI',
    x: 50,
    y: 76,
  },
  {
    id: 'AC-01',
    label: '空調設備',
    room: '機房',
    kind: 'fault',
    state: 'fault',
    status: '空調故障警報',
    signal: 'DI',
    x: 72,
    y: 76,
  },
];

export function FloorPlanDemo() {
  const [baseSize, setBaseSize] = useState(defaultMarkerBaseSize);
  const acknowledgements = useAcknowledgements(undefined, ['WL-01:value']);
  const devices = sensors.map((sensor) => {
    const device = sensorDevice(sensor);
    return {
      ...device,
      points: acknowledgements.apply(device.points, `${device.id}:`),
    };
  });

  return (
    <section className="panel wide" id="floor-point-preview">
      <h2>平面圖標記預覽</h2>
      <p>
        滑鼠移到標記上展開卡片，移開收起；點選標記固定卡片，再點一次或點空白處收起，按
        Esc 也可收起。可同時固定多張卡片，警報可在卡片內確認。
      </p>
      <label className="gallery-range">
        標記基準大小（原圖像素）
        <input
          type="range"
          min="32"
          max="96"
          step="4"
          value={baseSize}
          onChange={(event) => setBaseSize(event.currentTarget.valueAsNumber)}
        />
        <output>{baseSize}</output>
      </label>
      <p className="gallery-hint">
        標記依平面圖顯示寬度等比例縮放，最小 24 CSS 像素，卡片大小不變。
      </p>
      <FloorPlan
        image={previewFloorImage()}
        devices={devices}
        markerBaseSize={baseSize}
        onAcknowledge={(device, point) =>
          acknowledgements.acknowledge(`${device.id}:${point.id}`)
        }
      />
    </section>
  );
}
