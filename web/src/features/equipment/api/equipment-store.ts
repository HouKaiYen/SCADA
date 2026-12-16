import {
  loadCommunicationData,
  saveCommunicationData,
  type ReadFault,
  type Area,
  type BacnetDevice,
  type Address,
  type AddressSource,
  type CommunicationModule,
} from '@/features/communication';
import {
  defaultNumber,
  emptyAlarm,
  type Alarm,
  type Equipment,
  type Decoding,
  type EquipmentData,
  type Point,
} from '../model/equipment';
import { bindMeterItem, meterItems } from '../model/meter';
import { hasPages } from '@/features/subsystems';

const keyOf = (version: number) => `scada-preview-io-v${version}`;

function range(
  moduleId: string,
  area: Area,
  from: number,
  count: number,
  notes: string[] = [],
): Address[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${moduleId}-${area}-${from + index}`,
    moduleId,
    area,
    offset: from + index,
    note: notes[index] ?? '',
  }));
}

const at = (moduleId: string, area: Area, offset: number) =>
  `${moduleId}-${area}-${offset}`;

function point(
  addressId: string,
  equipmentId: string,
  pointName: string,
  /** false 為唯讀；字串為可控制並指定實際值點位 id（空字串為無實際值） */
  writable: false | string,
  decode: Decoding,
  texts: { off?: string; on?: string; unit?: string } = {},
  alarm?: Partial<Alarm>,
): Point {
  return {
    id: `${addressId}-${pointName}`,
    addressId,
    equipmentId,
    pointName,
    writable: writable !== false,
    feedbackPointId: writable || undefined,
    decode,
    icon: /故障|火警/.test(pointName)
      ? 'fault'
      : pointName === '水位'
        ? 'waterLevel'
        : pointName === '上行'
          ? 'elevatorUp'
          : pointName === '下行'
            ? 'elevatorDown'
            : undefined,
    offText: texts.off ?? '',
    onText: texts.on ?? '',
    unit: texts.unit ?? '',
    alarm: alarm ? { ...emptyAlarm, enabled: true, ...alarm } : emptyAlarm,
  };
}

const bit: Decoding = { kind: 'bit' };
/** 常閉接點 */
const nc: Decoding = { kind: 'bit', invert: true };
const run = { off: '停止', on: '運轉' };
const fault = { off: '正常', on: '故障' };
const cmd = { off: '停止', on: '啟動' };
const float32 = (multiplier = 1, decimals = 1): Decoding => ({
  ...defaultNumber,
  kind: 'number',
  format: 'float32',
  lowWordFirst: true,
  multiplier,
  decimals,
});

/** 示範用 BACnet/IP 設備與物件。 */
const bacnetDevices: readonly BacnetDevice[] = [
  {
    id: 'bac-ch-01',
    protocol: 'bacnetIp',
    name: '冰水主機 CH-01',
    host: '192.168.20.11',
    port: 47808,
    online: true,
  },
  {
    id: 'bac-facp-01',
    protocol: 'bacnetIp',
    name: '消防受信總機 FACP-01',
    host: '192.168.20.31',
    port: 47808,
    online: true,
  },
  {
    id: 'bac-el-01',
    protocol: 'bacnetIp',
    name: '客梯 EL-01',
    host: '192.168.20.40',
    port: 47808,
    online: true,
  },
];
const bacnetObjects: readonly Address[] = [
  ...range('bac-ch-01', 'binaryInput', 1, 2, ['運轉狀態', '故障']),
  ...range('bac-ch-01', 'binaryOutput', 1, 1, ['啟停']),
  ...range('bac-ch-01', 'analogInput', 1, 3, [
    '冰水出水溫度',
    '冰水回水溫度',
    '負載率',
  ]),
  ...range('bac-ch-01', 'analogValue', 1, 1, ['出水溫度設定']),
  ...range('bac-ch-01', 'multiStateValue', 1, 1, ['運轉模式']),
  ...range('bac-facp-01', 'binaryInput', 1, 4, [
    '火警',
    '故障',
    '迴路 1',
    '迴路 2',
  ]),
  ...range('bac-el-01', 'analogInput', 1, 1, ['目前樓層']),
  ...range('bac-el-01', 'multiStateInput', 1, 1, ['運轉方向']),
];

/** 示範用多迴路電表（3 迴路，每迴路 16 個暫存器）與水表（2 迴路，每迴路 8 個）。 */
const meterModules: readonly CommunicationModule[] = [
  {
    id: 'pm-10',
    connectionId: 'demo-gateway-b1',
    name: '多迴路電表 PM-10',
    unitId: 50,
    online: true,
  },
  {
    id: 'wm-10',
    connectionId: 'demo-gateway-b1',
    name: '多迴路水表 WM-10',
    unitId: 51,
    online: true,
  },
];
const meterCircuits = [
  { moduleId: 'pm-10', kind: 'electric', circuit: 1, from: 0, size: 16 },
  { moduleId: 'pm-10', kind: 'electric', circuit: 2, from: 16, size: 16 },
  { moduleId: 'pm-10', kind: 'electric', circuit: 3, from: 32, size: 16 },
  { moduleId: 'wm-10', kind: 'water', circuit: 1, from: 0, size: 8 },
  { moduleId: 'wm-10', kind: 'water', circuit: 2, from: 8, size: 8 },
] as const;
const meterAddresses: readonly Address[] = meterCircuits.flatMap(
  ({ moduleId, kind, circuit, from, size }) =>
    range(
      moduleId,
      'holdingRegister',
      from,
      size,
      meterItems[kind].flatMap(({ label }) => [
        `迴路 ${circuit} ${label}`,
        `（迴路 ${circuit} ${label} 第 2 字組）`,
      ]),
    ),
);
/** 已設定的示範表；電表迴路 3 與水表迴路 2 留作新增練習。 */
const meterEquipment: readonly Equipment[] = [
  {
    id: 'meter-e1',
    name: '3F 空調迴路',
    subsystemId: 'energy',
    pageId: '',
    icon: 'meter',
    meter: { kind: 'electric', moduleId: 'pm-10' },
  },
  {
    id: 'meter-e2',
    name: '3F 插座迴路',
    subsystemId: 'energy',
    pageId: '',
    icon: 'meter',
    meter: { kind: 'electric', moduleId: 'pm-10' },
  },
  {
    id: 'meter-w1',
    name: '3F 總水表',
    subsystemId: 'energy',
    pageId: '',
    icon: 'waterMeter',
    meter: { kind: 'water', moduleId: 'wm-10' },
  },
];
const meterPoints: readonly Point[] = meterEquipment.flatMap(
  (equipment, index) => {
    const { moduleId, kind, from } = meterCircuits[[0, 1, 3][index]];
    return meterItems[kind].flatMap((item, order) => {
      const address = meterAddresses.find(
        ({ id }) => id === at(moduleId, 'holdingRegister', from + order * 2),
      );
      return address
        ? [
            {
              ...bindMeterItem(equipment, item, address, {
                format: 'float32',
                lowWordFirst: true,
              }),
              id: `${address.id}-${item.label}`,
            },
          ]
        : [];
    });
  },
);

/** 示範用溫濕度感測器：常駐顯示在空調頁側邊。 */
const climateModule: CommunicationModule = {
  id: 'th-01',
  connectionId: 'demo-rtu-com3',
  name: '溫濕度感測器 TH-01',
  unitId: 6,
  online: true,
};
const climateAddresses = range('th-01', 'inputRegister', 0, 2, [
  '溫度 ×0.1',
  '濕度 ×0.1',
]);
const climateEquipment: Equipment = {
  id: 'th-3f',
  name: '3F 溫濕度',
  subsystemId: 'hvac',
  pageId: '3F',
  icon: 'temperature',
  pinned: true,
};
const climatePoints = [
  { name: '溫度', unit: '℃' },
  { name: '濕度', unit: '%RH' },
].map(({ name, unit }, index) =>
  point(
    climateAddresses[index].id,
    climateEquipment.id,
    name,
    false,
    { ...defaultNumber, multiplier: 0.1, decimals: 1 },
    { unit },
  ),
);

/** 補上溫濕度感測器；3F 已有空調設備時一併建立示範設備。 */
function withClimate(data: EquipmentData): EquipmentData {
  const hasHvac = data.equipment.some(
    ({ subsystemId, pageId }) => subsystemId === 'hvac' && pageId === '3F',
  );
  return {
    ...data,
    modules: [...data.modules, climateModule],
    addresses: [...data.addresses, ...climateAddresses],
    ...(hasHvac && {
      equipment: [...data.equipment, climateEquipment],
      points: [...data.points, ...climatePoints],
    }),
  };
}

/** 示範用 R 型受信總機：每層一個暫存器，位元 0–1 為偵煙、2–3 為偵溫、4–5 為手動報警機。 */
const loopModule: CommunicationModule = {
  id: 'fi-02',
  connectionId: 'demo-gateway-b1',
  name: '消防受信總機介面 FI-02',
  unitId: 21,
  online: true,
};
const loopFloors = Array.from({ length: 10 }, (_, index) => `${index + 3}F`);
const loopAddresses = range(
  'fi-02',
  'holdingRegister',
  0,
  loopFloors.length,
  loopFloors.map((floor) => `${floor} 迴路狀態`),
);
const loopEquipment: Equipment = {
  id: 'facp-2',
  name: 'R 型受信總機',
  subsystemId: 'fire',
  pageId: '3F',
  icon: 'alarmHorn',
};
const loopPoints = loopFloors.flatMap((floor, index) =>
  ['偵煙', '偵溫', '手動報警機'].map((name, order) =>
    point(
      loopAddresses[index].id,
      loopEquipment.id,
      `${floor} ${name}`,
      false,
      {
        kind: 'bitField',
        startBit: order * 2,
        length: 2,
        codes: [
          { code: '0', text: '正常' },
          { code: '1', text: '斷線', level: '一般' },
          { code: '2', text: '動作', level: '重大' },
        ],
      },
      {},
      { condition: 'code' },
    ),
  ),
);

/** 補上各樓層消防迴路；3F 已有消防設備時一併建立示範總機。 */
function withFireLoops(data: EquipmentData): EquipmentData {
  const hasFire = data.equipment.some(
    ({ subsystemId, pageId }) => subsystemId === 'fire' && pageId === '3F',
  );
  return {
    ...data,
    modules: [...data.modules, loopModule],
    addresses: [...data.addresses, ...loopAddresses],
    ...(hasFire && {
      equipment: [...data.equipment, loopEquipment],
      points: [...data.points, ...loopPoints],
    }),
  };
}

/** 示範用消防泵浦與水箱：只監視，不控制。 */
const fireWaterModule: CommunicationModule = {
  id: 'fw-01',
  connectionId: 'demo-gateway-b1',
  name: 'ADAM-6052 消防機房',
  unitId: 22,
  online: true,
};
const fireWaterAddresses = [
  ...range('fw-01', 'discreteInput', 0, 3, [
    '消防泵浦運轉',
    '消防泵浦故障',
    '消防水箱低水位',
  ]),
  ...range('fw-01', 'inputRegister', 0, 1, ['消防水箱水位 ×0.1%']),
];
const fireWaterEquipment: readonly Equipment[] = [
  {
    id: 'fp-01',
    name: '消防泵浦 FP-01',
    subsystemId: 'fire',
    pageId: '3F',
    icon: 'pump',
    runPointId: `${at('fw-01', 'discreteInput', 0)}-運轉`,
  },
  {
    id: 'ft-01',
    name: '消防水箱 FT-01',
    subsystemId: 'fire',
    pageId: '3F',
    icon: 'waterLevel',
  },
];
const fireWaterPoints = [
  point(at('fw-01', 'discreteInput', 0), 'fp-01', '運轉', false, bit, run),
  point(at('fw-01', 'discreteInput', 1), 'fp-01', '故障', false, bit, fault, {
    condition: 'on',
    text: '重大-3F-消防泵浦 FP-01-故障',
    level: '重大',
  }),
  point(
    at('fw-01', 'inputRegister', 0),
    'ft-01',
    '水位',
    false,
    { ...defaultNumber, multiplier: 0.1, decimals: 1 },
    { unit: '%' },
  ),
  point(
    at('fw-01', 'discreteInput', 2),
    'ft-01',
    '低水位',
    false,
    bit,
    { off: '正常', on: '低水位' },
    {
      condition: 'on',
      text: '重大-3F-消防水箱 FT-01-低水位',
      level: '重大',
    },
  ),
];

/** 既有消防設備依名稱區分受信總機；3F 已有消防設備時補上示範泵浦與水箱。 */
function withFireWater(data: EquipmentData): EquipmentData {
  const equipment = data.equipment.map((item) =>
    item.subsystemId === 'fire' && item.firePanel === undefined
      ? { ...item, firePanel: /受信|總機/.test(item.name) }
      : item,
  );
  const hasFire = equipment.some(
    ({ subsystemId, pageId }) => subsystemId === 'fire' && pageId === '3F',
  );
  return {
    modules: [...data.modules, fireWaterModule],
    addresses: [...data.addresses, ...fireWaterAddresses],
    equipment: hasFire ? [...equipment, ...fireWaterEquipment] : equipment,
    points: hasFire ? [...data.points, ...fireWaterPoints] : data.points,
  };
}

/**
 * 預覽示範資料。研華 ADAM-6050 的 DI 位於 00001–00012、DO 位於 00017–00022；
 * 電表以 float32 跨兩個暫存器；消防介面以位元拆分與代碼對照表示狀態。
 */
const demo: EquipmentData = withFireWater(
  withFireLoops(
    withClimate({
      modules: [
        {
          id: 'io-b1a',
          connectionId: 'demo-gateway-b1',
          name: 'ADAM-6050 IO-B1A',
          unitId: 1,
          online: true,
        },
        {
          id: 'pm-01',
          connectionId: 'demo-gateway-b1',
          name: '電表 PM-01',
          unitId: 10,
          online: false,
        },
        {
          id: 'fi-01',
          connectionId: 'demo-gateway-b1',
          name: '消防受信總機介面 FI-01',
          unitId: 20,
          online: true,
        },
        {
          id: 'ddc-01',
          connectionId: 'demo-gateway-b1',
          name: '空調 DDC-01',
          unitId: 30,
          online: true,
        },
        {
          id: 'io-3f',
          connectionId: 'demo-io-3f',
          name: 'ADAM-6050 IO-3F',
          unitId: 1,
          online: true,
        },
        {
          id: 'lt-01',
          connectionId: 'demo-rtu-com3',
          name: '水位計 LT-01',
          unitId: 1,
          online: true,
        },
        {
          id: 'io-1f',
          connectionId: 'demo-gateway-b1',
          name: 'ADAM-6052 IO-1F',
          unitId: 3,
          online: true,
        },
        {
          id: 'elv-01',
          connectionId: 'demo-rtu-com3',
          name: '永大 SEBA 電梯 1',
          unitId: 5,
          online: true,
        },
        {
          id: 'plx-01',
          connectionId: 'demo-gateway-b1',
          name: 'PLX 燈控',
          unitId: 40,
          online: true,
        },
        {
          id: 'pc-02',
          connectionId: 'demo-rtu-com3',
          name: '泵浦控制器 PC-02',
          unitId: 2,
          online: false,
        },
        ...meterModules,
        ...bacnetDevices,
      ],
      addresses: [
        ...meterAddresses,
        ...bacnetObjects,
        ...range('io-b1a', 'coil', 0, 12),
        ...range('io-b1a', 'coil', 16, 6),
        ...range('pm-01', 'holdingRegister', 0, 6, [
          '電流 L',
          '電流 H',
          '電壓 L',
          '電壓 H',
          '功率 L',
          '功率 H',
        ]),
        ...range('pm-01', 'holdingRegister', 6, 2, [
          '累積電能 L',
          '累積電能 H',
        ]),
        ...range('pm-01', 'holdingRegister', 10, 1, ['電能小數位']),
        ...range('fi-01', 'holdingRegister', 0, 3, [
          '狀態字組',
          '運轉模式',
          '迴路 1–8 狀態',
        ]),
        ...range('ddc-01', 'inputRegister', 0, 1, ['回風溫度 ×0.1']),
        ...range('ddc-01', 'holdingRegister', 0, 3, [
          '溫度設定 ×0.1',
          '冷氣電源',
          '冷氣運轉模式',
        ]),
        ...range('ddc-01', 'inputRegister', 1, 1, ['冷氣電源狀態']),
        ...range('elv-01', 'holdingRegister', 0, 1, ['電梯狀態']),
        ...range('plx-01', 'holdingRegister', 3000, 1, ['迴路 2']),
        ...range('io-3f', 'coil', 0, 12),
        ...range('io-3f', 'coil', 16, 6),
        ...range('lt-01', 'inputRegister', 0, 1, ['水位 ×0.1%']),
        ...range('pc-02', 'discreteInput', 0, 4),
        ...range('io-1f', 'discreteInput', 0, 8, [
          '紅外線 A',
          '玻璃破碎',
          '門位',
          'ATS 台電側到位',
          'ATS 發電機側到位',
        ]),
      ],
      equipment: [
        ...meterEquipment,
        {
          id: 'ch-01',
          name: '冰水主機 CH-01',
          subsystemId: 'hvac',
          pageId: '3F',
          icon: 'acSwitch',
          runPointId: `${at('bac-ch-01', 'binaryInput', 1)}-運轉狀態`,
        },
        {
          id: 'ahu-01',
          name: '空調箱 AHU-01',
          subsystemId: 'hvac',
          pageId: '3F',
          icon: 'acSwitch',
          runPointId: `${at('io-b1a', 'coil', 0)}-運轉回授`,
        },
        {
          id: 'ef-01',
          name: '排風機 EF-01',
          subsystemId: 'ventilation',
          pageId: '3F',
          icon: 'fan',
          runPointId: `${at('io-b1a', 'coil', 2)}-運轉回授`,
        },
        {
          id: 'mdb-01',
          name: '主配電盤 MDB-01',
          subsystemId: 'power',
          pageId: '3F',
          icon: 'meter',
        },
        {
          id: 'facp',
          name: '消防受信總機',
          subsystemId: 'fire',
          pageId: '3F',
          icon: 'alarmHorn',
        },
        {
          id: 'l-3f',
          name: '公共照明 L-3F',
          subsystemId: 'lighting',
          pageId: '3F',
          icon: 'light',
        },
        {
          id: 'wt-01',
          name: '蓄水池 WT-01',
          subsystemId: 'water',
          pageId: '3F',
          icon: 'waterLevel',
        },
        {
          id: 'p-02',
          name: '揚水泵 P-02',
          subsystemId: 'water',
          pageId: '3F',
          icon: 'pump',
          runPointId: `${at('pc-02', 'discreteInput', 0)}-運轉回授`,
        },
        {
          id: 'ats-1',
          name: 'ATS-1',
          subsystemId: 'power',
          pageId: '3F',
          icon: 'ats',
          runPointId: `${at('io-1f', 'discreteInput', 3)}-ATS 回授`,
        },
        {
          id: 'ac-1',
          name: '冷氣 AC-1',
          subsystemId: 'hvac',
          pageId: '3F',
          icon: 'acSwitch',
          runPointId: `${at('ddc-01', 'inputRegister', 1)}-電源狀態`,
          pinned: true,
        },
        {
          id: 'elv-1',
          name: '電梯 1',
          subsystemId: 'elevator',
          pageId: '3F',
          icon: 'elevator',
        },
        {
          id: 'zone-1f',
          name: '3F 保全區',
          subsystemId: 'safety',
          pageId: '3F',
          icon: 'infrared',
        },
      ],
      points: [
        ...meterPoints,
        point(
          at('bac-ch-01', 'binaryInput', 1),
          'ch-01',
          '運轉狀態',
          false,
          bit,
          run,
        ),
        point(
          at('bac-ch-01', 'binaryInput', 2),
          'ch-01',
          '故障',
          false,
          bit,
          fault,
          {
            condition: 'on',
            text: '重大-3F-冰水主機 CH-01-故障',
            level: '重大',
          },
        ),
        point(
          at('bac-ch-01', 'binaryOutput', 1),
          'ch-01',
          '啟停',
          `${at('bac-ch-01', 'binaryInput', 1)}-運轉狀態`,
          bit,
          cmd,
        ),
        point(
          at('bac-ch-01', 'analogInput', 1),
          'ch-01',
          '冰水出水溫度',
          false,
          { kind: 'analog', decimals: 1 },
          { unit: '℃' },
          {
            condition: 'high',
            threshold: '12',
            text: '一般-3F-冰水主機 CH-01-高於12℃',
          },
        ),
        point(
          at('bac-ch-01', 'analogValue', 1),
          'ch-01',
          '出水溫度設定',
          `${at('bac-ch-01', 'analogInput', 1)}-冰水出水溫度`,
          { kind: 'analog', decimals: 1 },
          { unit: '℃' },
        ),
        point(
          at('bac-ch-01', 'multiStateValue', 1),
          'ch-01',
          '運轉模式',
          false,
          {
            kind: 'codeMap',
            codes: [
              { code: '1', text: '製冷' },
              { code: '2', text: '儲冰' },
              { code: '3', text: '待機' },
            ],
          },
        ),
        point(at('io-b1a', 'coil', 0), 'ahu-01', '運轉回授', false, bit, run),
        point(at('io-b1a', 'coil', 1), 'ahu-01', '故障', false, bit, fault, {
          condition: 'on',
          text: '重大-3F-空調箱 AHU-01-故障',
          level: '重大',
        }),
        point(
          at('io-b1a', 'coil', 16),
          'ahu-01',
          '啟停',
          `${at('io-b1a', 'coil', 0)}-運轉回授`,
          bit,
          cmd,
        ),
        point(
          at('pm-01', 'holdingRegister', 0),
          'ahu-01',
          '電流',
          false,
          float32(),
          { unit: 'A' },
          {
            condition: 'high',
            threshold: '30',
            text: '一般-3F-空調箱 AHU-01-高於30A',
          },
        ),
        point(
          at('ddc-01', 'inputRegister', 0),
          'ahu-01',
          '回風溫度',
          false,
          { ...defaultNumber, multiplier: 0.1, decimals: 1 },
          { unit: '℃' },
        ),
        point(
          at('ddc-01', 'holdingRegister', 0),
          'ahu-01',
          '溫度設定',
          `${at('ddc-01', 'inputRegister', 0)}-回風溫度`,
          { ...defaultNumber, multiplier: 0.1, decimals: 1 },
          { unit: '℃' },
        ),
        point(
          at('pm-01', 'holdingRegister', 6),
          'mdb-01',
          '累積電能',
          false,
          {
            ...defaultNumber,
            format: 'uint32',
            lowWordFirst: true,
            decimalsSource: at('pm-01', 'holdingRegister', 10),
          },
          { unit: 'kWh' },
        ),
        point(at('io-b1a', 'coil', 2), 'ef-01', '運轉回授', false, bit, run),
        point(at('io-b1a', 'coil', 3), 'ef-01', '故障', false, nc, fault, {
          condition: 'on',
          text: '重大-3F-排風機 EF-01-故障',
          level: '重大',
        }),
        point(
          at('io-b1a', 'coil', 17),
          'ef-01',
          '啟停',
          `${at('io-b1a', 'coil', 2)}-運轉回授`,
          bit,
          cmd,
        ),
        point(
          at('fi-01', 'holdingRegister', 0),
          'facp',
          '火警',
          false,
          { kind: 'registerBit', bit: 0 },
          { off: '正常', on: '火警' },
          { condition: 'on', text: '重大-3F-消防受信總機-火警', level: '重大' },
        ),
        point(
          at('fi-01', 'holdingRegister', 0),
          'facp',
          '故障',
          false,
          { kind: 'registerBit', bit: 1 },
          { off: '正常', on: '故障' },
          { condition: 'on', text: '一般-3F-消防受信總機-故障', level: '一般' },
        ),
        point(
          at('fi-01', 'holdingRegister', 1),
          'facp',
          '運轉模式',
          false,
          {
            kind: 'codeMap',
            codes: [
              { code: '0', text: '正常監視' },
              { code: '1', text: '測試', level: '提示' },
              { code: '2', text: '停用', level: '重大' },
            ],
          },
          {},
          { condition: 'code' },
        ),
        // 消防主機每個迴路以 2 位元表示：0 正常、1 斷線、2 動作、3 通訊異常
        ...[1, 2].map((loop) =>
          point(
            at('fi-01', 'holdingRegister', 2),
            'facp',
            `迴路 ${loop}`,
            false,
            {
              kind: 'bitField',
              startBit: (loop - 1) * 2,
              length: 2,
              codes: [
                { code: '0', text: '正常' },
                { code: '1', text: '斷線', level: '一般' },
                { code: '2', text: '動作', level: '重大' },
                { code: '3', text: '通訊異常', level: '一般' },
              ],
            },
            {},
            { condition: 'code' },
          ),
        ),
        // 冷氣：電源與運轉模式寫入代碼，電源狀態為實際值
        point(
          at('ddc-01', 'holdingRegister', 1),
          'ac-1',
          '電源',
          `${at('ddc-01', 'inputRegister', 1)}-電源狀態`,
          {
            kind: 'codeMap',
            codes: [
              { code: '0', text: '關機' },
              { code: '1', text: '開機' },
            ],
          },
        ),
        point(at('ddc-01', 'holdingRegister', 2), 'ac-1', '運轉模式', '', {
          kind: 'codeMap',
          codes: [
            { code: '0', text: '冷氣' },
            { code: '1', text: '除濕' },
            { code: '2', text: '送風' },
            { code: '3', text: '自動' },
            { code: '4', text: '暖氣' },
          ],
        }),
        point(at('ddc-01', 'inputRegister', 1), 'ac-1', '電源狀態', false, {
          kind: 'codeMap',
          codes: [
            { code: '0', text: '關機' },
            { code: '1', text: '開機' },
          ],
        }),
        // 電梯狀態暫存器：位元 0–6 樓層、7 上行、8 下行、11–15 運轉模式
        point(at('elv-01', 'holdingRegister', 0), 'elv-1', '樓層', false, {
          kind: 'bitField',
          startBit: 0,
          length: 7,
          codes: ['B2', 'B1', '1F', '2F', '3F', '4F'].map((text, index) => ({
            code: String(index + 1),
            text,
          })),
        }),
        point(
          at('elv-01', 'holdingRegister', 0),
          'elv-1',
          '上行',
          false,
          { kind: 'registerBit', bit: 7 },
          { off: '—', on: '上行' },
        ),
        point(
          at('elv-01', 'holdingRegister', 0),
          'elv-1',
          '下行',
          false,
          { kind: 'registerBit', bit: 8 },
          { off: '—', on: '下行' },
        ),
        point(
          at('elv-01', 'holdingRegister', 0),
          'elv-1',
          '運轉模式',
          false,
          {
            kind: 'bitField',
            startBit: 11,
            length: 5,
            codes: [
              { code: '0', text: '空白' },
              { code: '1', text: '故障', level: '重大' },
              { code: '3', text: '地震管制', level: '重大' },
              { code: '8', text: '火災管制', level: '重大' },
              { code: '14', text: '保守運轉', level: '提示' },
              { code: '31', text: '自動運轉' },
            ],
          },
          {},
          { condition: 'code' },
        ),
        // 燈控以 0／255 作為開關值
        point(at('plx-01', 'holdingRegister', 3000), 'l-3f', '迴路 2', '', {
          kind: 'codeMap',
          codes: [
            { code: '0', text: '關燈' },
            { code: '255', text: '開燈' },
          ],
        }),
        point(at('io-3f', 'coil', 0), 'l-3f', '迴路 1 狀態', false, bit, {
          off: '關',
          on: '開',
        }),
        point(
          at('io-3f', 'coil', 16),
          'l-3f',
          '迴路 1 開關',
          `${at('io-3f', 'coil', 0)}-迴路 1 狀態`,
          bit,
          { off: '關', on: '開' },
        ),
        point(
          at('lt-01', 'inputRegister', 0),
          'wt-01',
          '水位',
          false,
          { ...defaultNumber, kind: 'number', multiplier: 0.1, decimals: 1 },
          { unit: '%' },
          {
            condition: 'low',
            threshold: '20',
            text: '重大-3F-蓄水池 WT-01-低於20%',
            level: '重大',
          },
        ),
        point(
          at('pc-02', 'discreteInput', 0),
          'p-02',
          '運轉回授',
          false,
          bit,
          run,
        ),
        point(
          at('pc-02', 'discreteInput', 1),
          'p-02',
          '故障',
          false,
          bit,
          fault,
          {
            condition: 'on',
            text: '重大-3F-揚水泵 P-02-故障',
            level: '重大',
          },
        ),
        {
          ...point(
            at('io-1f', 'discreteInput', 0),
            'zone-1f',
            '紅外線 A',
            false,
            bit,
            { off: '正常', on: '偵測' },
            {
              condition: 'on',
              text: '重大-3F-3F 保全區-偵測',
              level: '重大',
              armingSwitch: true,
            },
          ),
          icon: 'infrared',
        },
        {
          ...point(
            at('io-1f', 'discreteInput', 1),
            'zone-1f',
            '玻璃破碎',
            false,
            bit,
            { off: '正常', on: '破碎' },
            {
              condition: 'on',
              text: '重大-3F-3F 保全區-破碎',
              level: '重大',
              armingSwitch: true,
            },
          ),
          icon: 'glassBreak',
        },
        {
          ...point(
            at('io-1f', 'discreteInput', 2),
            'zone-1f',
            '門位',
            false,
            bit,
            {
              off: '關閉',
              on: '開啟',
            },
          ),
          icon: 'door',
        },
        {
          ...point(
            at('io-1f', 'discreteInput', 3),
            'ats-1',
            'ATS 回授',
            false,
            {
              kind: 'bitPair',
              secondAddressId: at('io-1f', 'discreteInput', 4),
              states: [
                { code: '10', text: '台電供電' },
                { code: '01', text: '發電機供電', level: '一般' },
                { code: '00', text: '無到位回授', level: '重大' },
                { code: '11', text: '兩側皆有回授', level: '重大' },
              ],
            },
            {},
            { condition: 'code' },
          ),
          icon: 'ats',
        },
      ],
    }),
  ),
);

/** 先前版本的預覽設定只補上之後新增的通訊模組與位址，設備與點位不變。 */
function upgrade(
  data: EquipmentData,
  modules: readonly AddressSource[],
  addresses: readonly Address[],
): EquipmentData {
  return {
    ...data,
    modules: [...data.modules, ...modules],
    addresses: [...data.addresses, ...addresses],
  };
}

/** 能源管理沒有平面圖頁面：既有的電表與水表改為不指定頁面。 */
function withoutEnergyPages(data: EquipmentData): EquipmentData {
  return {
    ...data,
    equipment: data.equipment.map((item) =>
      hasPages(item.subsystemId) ? item : { ...item, pageId: '' },
    ),
  };
}

/** 設備所在頁面的欄位原名 floorId，讀取舊資料時改為 pageId。 */
function withPageIds(data: EquipmentData): EquipmentData {
  return {
    ...data,
    equipment: data.equipment.map((item) => {
      const { floorId, ...rest } = item as Equipment & { floorId?: string };
      return floorId === undefined ? item : { ...rest, pageId: floorId };
    }),
  };
}

/** 舊版的完整預覽資料（模組、位址、設備與點位同存一個鍵）：各版本升到下一版的補充，依序套用。 */
const firstVersion = 13;
const upgrades: readonly ((data: EquipmentData) => EquipmentData)[] = [
  (data) => upgrade(data, bacnetDevices, bacnetObjects),
  (data) => upgrade(data, meterModules, meterAddresses),
  withClimate,
  withFireLoops,
  withFireWater,
  withoutEnergyPages,
];
const lastVersion = firstVersion + upgrades.length;

/** 設備與點位；模組與位址存在通訊資料（communication-data-store）。 */
const equipmentKey = 'scada-preview-equipment-v1';

function loadStoredEquipment():
  Pick<EquipmentData, 'equipment' | 'points'> | undefined {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(equipmentKey) ?? 'null',
    );
    if (typeof value !== 'object' || value === null) return undefined;
    const { equipment, points } = value as Record<string, unknown>;
    return Array.isArray(equipment) && Array.isArray(points)
      ? ({ equipment, points } as Pick<EquipmentData, 'equipment' | 'points'>)
      : undefined;
  } catch {
    return undefined;
  }
}

/** 讀取舊版的完整預覽資料並升到最新；沒有時為示範資料。 */
function loadLegacyIo(): EquipmentData {
  try {
    for (let version = lastVersion; version >= firstVersion; version--) {
      const value = localStorage.getItem(keyOf(version));
      if (value !== null)
        return upgrades
          .slice(version - firstVersion)
          .reduce(
            (data, next) => next(data),
            withPageIds(JSON.parse(value) as EquipmentData),
          );
    }
  } catch {
    // 資料損壞時使用示範資料
  }
  return structuredClone(demo);
}

/** 通訊資料與設備資料各自讀取；尚未分開保存的部分取自舊版完整資料或示範資料。 */
export function loadEquipmentData(): EquipmentData {
  const communication = loadCommunicationData();
  const equipment = loadStoredEquipment();
  if (communication && equipment) return { ...communication, ...equipment };
  const legacy = loadLegacyIo();
  return {
    modules: communication?.modules ?? legacy.modules,
    addresses: communication?.addresses ?? legacy.addresses,
    equipment: equipment?.equipment ?? legacy.equipment,
    points: equipment?.points ?? legacy.points,
  };
}

export function saveEquipmentData({
  modules,
  addresses,
  equipment,
  points,
}: EquipmentData) {
  saveCommunicationData({ modules, addresses });
  localStorage.setItem(equipmentKey, JSON.stringify({ equipment, points }));
}

/** 各迴路依項目順序的示範讀值（工程值），以起始位址對應。 */
const circuitReadings = [
  [380.4, 72.5, 43.5, 60.01, 19.7, 0.91, 158_320.7],
  [380.1, 35.2, 22.2, 60.01, 6.5, 0.96, 48_210.4],
  [379.8, 18.6, 11.9, 60.01, 2.4, 0.98, 20_664.2],
  [2.4, 12_846.3],
  [0.6, 3_204.8],
];

/** 預覽用的實際讀值示範資料（邏輯值）；正式版由點位最新樣本取得。 */
export const demoReadings: Readonly<Record<string, number | string>> = {
  ...Object.fromEntries(
    meterCircuits.flatMap(({ moduleId, from }, index) =>
      circuitReadings[index].map((value, order) => [
        at(moduleId, 'holdingRegister', from + order * 2),
        value,
      ]),
    ),
  ),
  [at('fw-01', 'inputRegister', 0)]: 92.5,
  [climateAddresses[0].id]: 25.6,
  [climateAddresses[1].id]: 58.2,
  [`${at('bac-ch-01', 'binaryInput', 1)}-運轉狀態`]: 1,
  [`${at('bac-ch-01', 'binaryOutput', 1)}-啟停`]: 1,
  [`${at('bac-ch-01', 'analogInput', 1)}-冰水出水溫度`]: 7.2,
  [`${at('bac-ch-01', 'multiStateValue', 1)}-運轉模式`]: '1',
  [`${at('io-b1a', 'coil', 0)}-運轉回授`]: 1,
  [`${at('io-b1a', 'coil', 2)}-運轉回授`]: 0,
  // 常閉接點：正常時接點閉合，原始值為 1
  [`${at('io-b1a', 'coil', 3)}-故障`]: 1,
  [`${at('io-b1a', 'coil', 16)}-啟停`]: 1,
  [`${at('io-3f', 'coil', 16)}-迴路 1 開關`]: 1,
  [`${at('io-3f', 'coil', 0)}-迴路 1 狀態`]: 1,
  [`${at('lt-01', 'inputRegister', 0)}-水位`]: 67,
  [`${at('ddc-01', 'inputRegister', 0)}-回風溫度`]: 24.5,
  [`${at('fi-01', 'holdingRegister', 1)}-運轉模式`]: '0',
  [`${at('io-1f', 'discreteInput', 0)}-紅外線 A`]: 1,
  [`${at('ddc-01', 'inputRegister', 1)}-電源狀態`]: '1',
  [`${at('ddc-01', 'holdingRegister', 1)}-電源`]: '1',
  [`${at('ddc-01', 'holdingRegister', 2)}-運轉模式`]: '0',
  [`${at('elv-01', 'holdingRegister', 0)}-樓層`]: '3',
  [`${at('elv-01', 'holdingRegister', 0)}-上行`]: 1,
  [`${at('elv-01', 'holdingRegister', 0)}-運轉模式`]: '31',
  [`${at('plx-01', 'holdingRegister', 3000)}-迴路 2`]: '255',
  // 雙位元組合：台電側到位、發電機側未到位
  [`${at('io-1f', 'discreteInput', 3)}-ATS 回授`]: '10',
};

/** 預覽用的位址讀取失敗示範：IO-1F 的 DI 10007 逾時、10008 不存在。 */
export const demoReadFaults: Readonly<Record<string, ReadFault>> = {
  [at('io-1f', 'discreteInput', 6)]: { kind: 'timeout' },
  [at('io-1f', 'discreteInput', 7)]: { kind: 'exception', code: 2 },
};
