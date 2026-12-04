import type { PreviewSubsystem } from '../subsystems/preview-subsystems';
import type { FloorPlanPoint } from './gallery/FloorPlanIconPreview';

export const previewFloorPoints = {
  hvac: {
    room: '空調機房',
    companion: {
      id: 'TEMP-02',
      label: '回風溫度',
      room: '二樓回風區',
      kind: 'acSwitch',
      state: 'running',
      status: '運轉中',
      reading: '23.8 °C',
    },
  },
  power: {
    room: '主配電室',
    companion: {
      id: 'ATS-01',
      label: '自動切換開關',
      room: '備援電力室',
      kind: 'ats',
      state: 'ats-normal',
      status: '台電側到位',
      reading: '台電 DI 1 · 發電機 DI 0',
    },
  },
  lighting: {
    room: '公共走廊',
    companion: {
      id: 'L-02',
      label: '梯廳照明',
      room: '梯廳',
      kind: 'light',
      state: 'on',
      status: '已開啟',
      reading: '迴路回饋 ON',
    },
  },
  intercom: {
    room: '一樓梯廳',
    companion: {
      id: 'IC-02',
      label: '出入口對講機',
      room: '出入口',
      kind: 'intercom',
      state: 'normal',
      status: '待命',
      reading: '通訊正常',
    },
  },
  ventilation: {
    room: '排風機房',
    companion: {
      id: 'SF-01',
      label: '送風機',
      room: '送風機房',
      kind: 'fan',
      state: 'running',
      status: '運轉中',
      reading: '36 Hz',
    },
  },
  water: {
    room: '地下水池',
    companion: {
      id: 'P-02',
      label: '排水泵',
      room: '排水機房',
      kind: 'pump',
      state: 'running',
      status: '運轉中',
      reading: '出水壓力 2.1 bar',
    },
  },
  safety: {
    room: '地下停車區',
    companion: {
      id: 'PIR-01',
      label: '紅外線感知器',
      room: '設備走廊',
      kind: 'infrared',
      state: 'normal',
      status: '未觸發',
      reading: '感知點通訊正常',
    },
  },
  fire: {
    room: '受信總機室',
    companion: {
      id: 'FACP-R02',
      label: '二樓迴路回饋',
      room: '二樓防火區',
      kind: 'alarmHorn',
      state: 'stopped',
      status: '迴路正常',
      reading: '無火警與故障回饋',
    },
  },
  parking: {
    room: '地下停車區',
    companion: {
      id: 'PK-G01',
      label: '車道閘門',
      room: '出口車道',
      kind: 'shutterOpen',
      state: 'normal',
      status: '已開啟',
      reading: '閘門到位',
    },
  },
  elevator: {
    room: '客梯梯廳',
    companion: {
      id: 'EL-02',
      label: '服務梯',
      room: '服務梯梯廳',
      kind: 'elevator',
      state: 'going-down',
      status: '下行',
      reading: '6 樓',
    },
  },
  surveillance: {
    room: '大廳',
    companion: {
      id: 'CAM-02',
      label: '出入口攝影機',
      room: '出入口',
      kind: 'camera',
      state: 'normal',
      status: '連線正常',
      reading: '串流回饋正常',
    },
  },
  access: {
    room: '一樓門廳',
    companion: {
      id: 'AC-02',
      label: '後門門位',
      room: '後勤出入口',
      kind: 'doorClosed',
      state: 'normal',
      status: '已關閉',
      reading: '門磁回饋正常',
    },
  },
} satisfies Record<
  PreviewSubsystem['id'],
  { room: string; companion: FloorPlanPoint }
>;
