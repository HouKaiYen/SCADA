import { useState } from 'react';
import type {
  FloorPlanImage,
  AlarmAcknowledgement,
  FloorDevice,
  FloorPoint,
} from '@/shared/floor-plan';
import { DevicePlan } from '@/features/graphics';
import './intercom-floor-plan.css';

const points: Omit<FloorPoint, 'level'>[] = [
  {
    id: 'door',
    code: 'IC-DOOR-01',
    kind: 'doorClosed',
    label: '大門門位',
    value: '關閉',
    state: 'normal',
    signal: 'DI',
  },
  {
    id: 'window',
    code: 'IC-WINDOW-01',
    kind: 'window',
    label: '窗戶磁簧',
    value: '關閉',
    state: 'normal',
    signal: 'DI',
  },
  {
    id: 'co',
    code: 'IC-CO-01',
    kind: 'carbonMonoxide',
    label: '一氧化碳',
    value: '正常',
    state: 'normal',
    signal: 'DI',
  },
  {
    id: 'gas',
    code: 'IC-GAS-01',
    kind: 'gasLeak',
    label: '瓦斯偵測',
    value: '未偵測外洩',
    state: 'normal',
    signal: 'DI',
  },
  {
    id: 'sos',
    code: 'IC-SOS-01',
    kind: 'sos',
    label: '緊急求救',
    value: '未觸發',
    state: 'normal',
    signal: 'DI',
  },
];

function intercomDevice(alarm?: AlarmAcknowledgement): FloorDevice {
  return {
    id: 'IC-01',
    label: '梯廳對講機',
    kind: 'intercom',
    room: '3F 梯廳',
    x: 50,
    y: 43,
    iconSource: 'device',
    alarmOnly: true,
    points: points.map((point) =>
      point.id === 'sos' && alarm
        ? {
            ...point,
            value: '觸發',
            state: 'fault',
            level: 'alarm',
            ack: alarm,
          }
        : { ...point, level: 'normal' },
    ),
  };
}

/** 圖例頁的對講機示範：警報時自動展開卡片並只列警報點位，確認後保留到復歸。 */
export function IntercomFloorPlan({ image }: { image?: FloorPlanImage }) {
  const [alarm, setAlarm] = useState<AlarmAcknowledgement>();

  return (
    <div className="intercom-floor-plan">
      <DevicePlan
        image={image}
        devices={[intercomDevice(alarm)]}
        scope="intercom-sample"
        onAcknowledge={() => setAlarm('acknowledged')}
      />
      <button
        type="button"
        onClick={() => setAlarm(alarm ? undefined : 'unacknowledged')}
      >
        {alarm ? '模擬求救復歸' : '模擬緊急求救'}
      </button>
    </div>
  );
}
