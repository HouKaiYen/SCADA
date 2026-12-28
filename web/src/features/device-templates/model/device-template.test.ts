import { describe, expect, it } from 'vitest';
import type { ModbusConnection } from '@/features/communication';
import { applyDeviceImport } from './device-import-apply';
import {
  parseLoops,
  readRequests,
  templateProblems,
  type DeviceTemplate,
} from './device-template';
import {
  planDeviceImport,
  toImportRow,
  type ImportRow,
  type ImportSite,
} from './device-import-plan';
import type { EquipmentData } from '@/features/equipment';

/** 測試用：以 CSV 列描述多台設備，逐列經過匯入表單的檢查。 */
function parseDeviceRows(text: string, templates: readonly DeviceTemplate[]) {
  const rows: ImportRow[] = [];
  const problems: { line: number; message: string }[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const [
      model,
      host = '',
      port = '',
      unitId = '',
      loops = '',
      name = '',
      floor = '',
    ] = raw.split(',');
    if (index === 0 && model === '型號') return;
    const line = index + 1;
    const result = toImportRow(line, {
      template: templates.find((item) => item.name === model),
      host,
      port,
      unitId,
      loops,
      name,
      floor,
    });
    if ('row' in result) rows.push(result.row);
    else
      problems.push(...result.problems.map((message) => ({ line, message })));
  });
  return { rows, problems };
}

const meter: DeviceTemplate = {
  id: 'pm-8',
  name: 'PM-8',
  protocol: 'modbus',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 8,
  loopStride: 100,
  registerBlock: 64,
  coilBlock: 512,
  points: [
    {
      name: '電壓',
      area: 'holdingRegister',
      offset: 0,
      format: 'float32',
      decimals: 1,
      unit: 'V',
      meterItem: 'voltage',
    },
    {
      name: '累計電量',
      area: 'holdingRegister',
      offset: 2,
      format: 'float32',
      decimals: 1,
      unit: 'kWh',
      meterItem: 'energy',
    },
  ],
};

const vrv: DeviceTemplate = {
  id: 'vrv',
  name: 'VRV',
  protocol: 'bacnet',
  subsystemId: 'hvac',
  loops: 16,
  loopStride: 10,
  registerBlock: 64,
  coilBlock: 512,
  points: [
    { name: '運轉', area: 'binaryInput', offset: 1, unit: '' },
    { name: '啟停', area: 'binaryOutput', offset: 1, unit: '', writable: true },
    { name: '室溫', area: 'analogInput', offset: 1, decimals: 1, unit: '℃' },
  ],
};

const site: ImportSite = {
  isEnabled: () => true,
  subsystemName: (id) => (id === 'energy' ? '能源管理' : '空調'),
  homePagesOf: (subsystemId) =>
    subsystemId === 'energy' || subsystemId === 'hvac'
      ? [
          { id: 'b1', name: 'B1' },
          { id: '1f', name: '1F' },
        ]
      : [],
};

const gateway: ModbusConnection = {
  id: 'gw',
  transport: 'tcp',
  host: '192.168.3.243',
  port: 502,
  devices: [],
};

const empty: EquipmentData = {
  modules: [],
  addresses: [],
  equipment: [],
  points: [],
};

let counter = 0;
const createId = () => `id-${++counter}`;

describe('parseLoops', () => {
  it('空白為全部迴路，支援範圍與逗號', () => {
    expect(parseLoops('', 4)).toEqual([1, 2, 3, 4]);
    expect(parseLoops('1-3,6', 8)).toEqual([1, 2, 3, 6]);
    expect(parseLoops('2', 8)).toEqual([2]);
  });

  it('超出範圍或格式錯誤回傳 undefined', () => {
    expect(parseLoops('0-2', 8)).toBeUndefined();
    expect(parseLoops('7-9', 8)).toBeUndefined();
    expect(parseLoops('a', 8)).toBeUndefined();
  });
});

describe('toImportRow', () => {
  it('解析各欄並略過標題列', () => {
    const { rows, problems } = parseDeviceRows(
      '型號,IP,連接埠,Unit ID,迴路,名稱,頁面\nPM-8,192.168.3.243,502,1,1-2,B1盤-L{n},B1',
      [meter],
    );
    expect(problems).toEqual([]);
    expect(rows).toEqual([
      {
        line: 2,
        template: meter,
        host: '192.168.3.243',
        port: 502,
        unitId: 1,
        loops: [1, 2],
        name: 'B1盤-L{n}',
        floor: 'B1',
      },
    ]);
  });

  it('同一列的多個問題一次列出', () => {
    const { rows, problems } = parseDeviceRows(
      'XX,,70000,300,1-99,,B1\nPM-8,10.0.0.1,502,,,,',
      [meter],
    );
    expect(rows).toEqual([]);
    expect(problems).toEqual([
      { line: 1, message: '請選擇設備設定檔' },
      { line: 1, message: 'IP 或序列埠不可空白' },
      { line: 1, message: '連接埠須為 1–65535' },
      { line: 1, message: '設備名稱不可空白' },
      { line: 2, message: 'Modbus 型號須填 Unit ID' },
      { line: 2, message: '設備名稱不可空白' },
    ]);
  });

  it('BACnet 連接埠預設 47808、不需 Unit ID', () => {
    const { rows } = parseDeviceRows('VRV,192.168.5.10,,,1-2,空調-{n},1F', [
      vrv,
    ]);
    expect(rows[0]).toMatchObject({ port: 47808, unitId: undefined });
  });
});

describe('planDeviceImport', () => {
  it('沿用既有連線，新增模組並展開每個迴路', () => {
    const { rows } = parseDeviceRows(
      'PM-8,192.168.3.243,502,1,1-3,B1盤-L{n},B1',
      [meter],
    );
    const [plan] = planDeviceImport(rows, [gateway], empty, site);
    expect(plan.problems).toEqual([]);
    expect(plan.connection).toEqual({ kind: 'existing', id: 'gw' });
    expect(plan.module).toEqual({ kind: 'new', unitId: 1 });
    expect(plan.equipment.map((item) => item.name)).toEqual([
      'B1盤-L1',
      'B1盤-L2',
      'B1盤-L3',
    ]);
    // 第 3 迴路的累計電量：起點 2 + 2×100
    expect(plan.equipment[2].points[1].offset).toBe(202);
  });

  it('沒有 {n} 的多迴路名稱自動加上迴路編號', () => {
    const { rows } = parseDeviceRows('PM-8,10.0.0.9,502,1,1-2,電表,B1', [
      meter,
    ]);
    const [plan] = planDeviceImport(rows, [], empty, site);
    expect(plan.connection).toEqual({
      kind: 'new',
      host: '10.0.0.9',
      port: 502,
    });
    expect(plan.equipment.map((item) => item.name)).toEqual([
      '電表-1',
      '電表-2',
    ]);
  });

  it('列出頁面、序列埠、重複迴路與位址已使用等問題', () => {
    const data: EquipmentData = {
      modules: [
        {
          id: 'm1',
          connectionId: 'gw',
          name: '既有',
          unitId: 1,
          online: true,
        },
      ],
      addresses: [
        {
          id: 'a1',
          moduleId: 'm1',
          area: 'holdingRegister',
          offset: 0,
          note: '',
        },
      ],
      equipment: [
        { id: 'e1', name: '舊電表', subsystemId: 'energy', pageId: 'b1' },
      ],
      points: [
        {
          id: 'p1',
          addressId: 'a1',
          equipmentId: 'e1',
          pointName: '電壓',
          writable: false,
          decode: { kind: 'bit' },
          offText: '',
          onText: '',
          unit: '',
          alarm: {
            enabled: false,
            condition: 'on',
            threshold: '',
            text: '',
            level: '一般',
          },
        },
      ],
    };
    const { rows } = parseDeviceRows(
      [
        'PM-8,192.168.3.243,502,1,1,A-{n},B1',
        'PM-8,192.168.3.243,502,1,2,B-{n},9F',
        'PM-8,192.168.3.243,502,1,2,C-{n},B1',
        'PM-8,COM7,,3,1,D-{n},B1',
      ].join('\n'),
      [meter],
    );
    const plans = planDeviceImport(rows, [gateway], data, site);
    expect(plans.map((item) => item.problems)).toEqual([
      ['迴路 1 的 40001 已被「舊電表」的「電壓」使用'],
      [],
      ['迴路 2 與第 2 列重複'],
      ['序列埠 COM7 尚未建立，請先新增 RTU 匯流排'],
    ]);
  });

  it('能源管理沒有頁面：不檢查頁面，設備不指定頁面', () => {
    const { rows } = parseDeviceRows('PM-8,10.0.0.9,502,1,1,電表,9F', [meter]);
    const [plan] = planDeviceImport(rows, [], empty, {
      ...site,
      homePagesOf: () => [],
    });
    expect(plan.problems).toEqual([]);
    expect(plan.pageId).toBe('');
  });

  it('子系統尚未啟用時先提醒，不必等伺服器拒絕', () => {
    const { rows } = parseDeviceRows('PM-8,10.0.0.9,502,1,1,電表,', [meter]);
    const [plan] = planDeviceImport(rows, [], empty, {
      ...site,
      isEnabled: () => false,
    });
    expect(plan.problems).toEqual([
      '「能源管理」子系統尚未啟用，請先在「子系統及頁面」啟用',
    ]);
  });

  it('其他子系統的頁面須在該子系統的頁面中，空白為第一頁', () => {
    const { rows } = parseDeviceRows(
      'VRV,192.168.5.10,,,1,空調,9F\nVRV,192.168.5.11,,,1,空調,',
      [vrv],
    );
    const plans = planDeviceImport(rows, [], empty, site);
    expect(plans.map((item) => item.problems)).toEqual([
      ['頁面「9F」不在「空調」子系統的頁面中'],
      [],
    ]);
    expect(plans[1].pageId).toBe('b1');
  });
});

describe('applyDeviceImport', () => {
  it('建立連線、模組、位址、設備與點位', () => {
    const { rows } = parseDeviceRows('PM-8,10.0.0.9,502,5,1-2,電表-L{n},B1', [
      meter,
    ]);
    const plans = planDeviceImport(rows, [], empty, site);
    const result = applyDeviceImport(plans, [], empty, createId);
    expect(result.connections).toHaveLength(1);
    expect(result.connections[0]).toMatchObject({
      host: '10.0.0.9',
      port: 502,
    });
    expect(result.data.modules).toHaveLength(1);
    expect(result.data.modules[0]).toMatchObject({ unitId: 5 });
    // 2 迴路 × 2 點 × float32 2 個暫存器
    expect(result.data.addresses).toHaveLength(8);
    expect(result.data.equipment.map((item) => item.meter)).toEqual([
      { kind: 'electric', moduleId: result.data.modules[0].id },
      { kind: 'electric', moduleId: result.data.modules[0].id },
    ]);
    const energy = result.data.points.find(
      (item) =>
        item.equipmentId === result.data.equipment[1].id &&
        item.meterItem === 'energy',
    );
    expect(energy).toMatchObject({
      pointName: '累計電量',
      unit: 'kWh',
      decode: { kind: 'number', format: 'float32', decimals: 1 },
    });
    const start = result.data.addresses.find((a) => a.id === energy?.addressId);
    expect(start?.offset).toBe(102);
  });

  it('BACnet 同一 IP 建立一台 BACnet 設備，物件編號依迴路偏移', () => {
    const { rows } = parseDeviceRows('VRV,192.168.5.10,,,1-2,空調-{n},1F', [
      vrv,
    ]);
    const plans = planDeviceImport(rows, [], empty, site);
    const result = applyDeviceImport(plans, [], empty, createId);
    expect(result.data.modules).toEqual([
      expect.objectContaining({
        protocol: 'bacnetIp',
        host: '192.168.5.10',
        port: 47808,
      }),
    ]);
    expect(
      result.data.addresses
        .filter((item) => item.area === 'analogInput')
        .map((item) => item.offset),
    ).toEqual([1, 11]);
    const command = result.data.points.find(
      (item) => item.pointName === '啟停',
    );
    expect(command?.writable).toBe(true);
  });
});

describe('readRequests', () => {
  it('連續位址依區塊大小合併，不連續另起一次', () => {
    const addresses = [
      ...Array.from({ length: 70 }, (_, offset) => ({
        area: 'holdingRegister' as const,
        offset,
      })),
      { area: 'holdingRegister' as const, offset: 200 },
      { area: 'coil' as const, offset: 0 },
      { area: 'coil' as const, offset: 1 },
    ];
    expect(readRequests(addresses, meter)).toEqual({ batch: 4, single: 73 });
  });
});

describe('templateProblems', () => {
  it('列出區塊大小、重疊與迴路位址超出範圍', () => {
    expect(
      templateProblems({
        ...meter,
        registerBlock: 200,
        loopStride: 2,
        points: [
          ...meter.points,
          { name: '', area: 'holdingRegister', offset: 65535, unit: '' },
        ],
      }),
    ).toEqual([
      '暫存器區塊須為 1–125',
      '第 3 點名稱不可空白',
      '迴路間距 2 小於每迴路使用的位址範圍 65536，迴路位址會重疊',
      '第 2 迴路起，第 3 點的位址超出 65535',
    ]);
  });
});
