import { moduleAddresses } from './device-template';
import { expect, it } from 'vitest';
import type { Address, AddressSource } from '@/features/communication';
import {
  defaultNumber,
  emptyAlarm,
  type Equipment,
  type EquipmentData,
  type Point,
} from '@/features/equipment';
import { applyDeviceImport } from './device-import-apply';
import { planDeviceImport } from './device-import-plan';
import { templateProblems, type DeviceTemplate } from './device-template';
import { parseTemplateFile, toTemplateFile } from './device-template-file';
import { templatesFromModule } from './template-from-module';

const module: AddressSource = {
  id: 'm',
  connectionId: 'c',
  name: '電表 1',
  unitId: 7,
  registerBlock: 32,
  online: true,
};
const pageName = (id: string) => (id === '' ? '' : '機房');

const address = (offset: number, area: Address['area'] = 'holdingRegister') =>
  ({
    id: `${area}${offset}`,
    moduleId: 'm',
    area,
    offset,
    note: '',
  }) as Address;
const device = (id: string, name: string, extra: Partial<Equipment> = {}) =>
  ({ id, name, subsystemId: 'water', pageId: 'p', ...extra }) as Equipment;
const point = (
  equipmentId: string,
  pointName: string,
  offset: number,
  extra: Partial<Point> = {},
): Point => ({
  id: `${equipmentId}-${pointName}`,
  addressId: address(offset).id,
  equipmentId,
  pointName,
  writable: false,
  decode: defaultNumber,
  offText: '',
  onText: '',
  unit: '',
  alarm: emptyAlarm,
  ...extra,
});
const site = (
  equipment: Equipment[],
  points: Point[],
  extra: Address[] = [],
  modules: AddressSource[] = [module],
): EquipmentData => ({
  modules,
  addresses: [
    ...Array.from({ length: 400 }, (_, offset) => address(offset)),
    ...extra,
  ],
  equipment,
  points,
});
const derive = (data: EquipmentData) =>
  templatesFromModule('m', data, pageName, () => 't');

/** 用設定檔在新的模組建立設備 */
function build(template: DeviceTemplate, loops: number[], name: string) {
  const empty = { modules: [], addresses: [], equipment: [], points: [] };
  const [plan] = planDeviceImport(
    [
      {
        line: 1,
        template,
        host: '10.0.0.9',
        port: 502,
        unitId: 1,
        loops,
        name,
        floor: '',
      },
    ],
    [],
    empty,
    {
      isEnabled: () => true,
      subsystemName: () => '',
      homePagesOf: () => [{ id: 'p', name: '機房' }],
    },
  );
  let id = 0;
  const { data } = applyDeviceImport(
    [plan!],
    [],
    empty,
    () => `new${id++}`,
    pageName,
  );
  const ref = (addressId: string) => {
    const found = data.addresses.find((item) => item.id === addressId)!;
    return `${found.area}:${found.offset}`;
  };
  return { data, ref };
}

it('點位排列相同、位址等距的設備成為多個迴路，不帶 IP 與 Unit ID', () => {
  const loops = [0, 100, 200];
  const [result, ...others] = derive(
    site(
      loops.map((_, at) =>
        device(`e${at}`, `電表 1-${at + 1}`, {
          subsystemId: 'energy',
          pageId: '',
          meter: { kind: 'electric', moduleId: 'm' },
        }),
      ),
      loops.flatMap((base, at) => [
        point(`e${at}`, '電壓', base, { unit: 'V', meterItem: 'voltage' }),
        point(`e${at}`, '電流', base + 1, {
          unit: 'A',
          meterItem: 'current',
          decode: {
            ...defaultNumber,
            format: 'float32',
            lowWordFirst: true,
            swapBytes: true,
          },
        }),
      ]),
    ),
  );
  expect(others).toEqual([]);
  expect(result!.notes).toEqual([]);
  expect(result!.template).toEqual({
    id: 't',
    name: '電表 1',
    protocol: 'modbus',
    subsystemId: 'energy',
    meterKind: 'electric',
    loops: 3,
    loopStride: 100,
    registerBlock: 32,
    coilBlock: 512,
    points: [
      expect.objectContaining({
        name: '電壓',
        area: 'holdingRegister',
        offset: 0,
        unit: 'V',
        meterItem: 'voltage',
      }),
      expect.objectContaining({
        name: '電流',
        offset: 1,
        format: 'float32',
        lowWordFirst: true,
        swapBytes: true,
      }),
    ],
  });
  expect(result!.template.points.every((item) => !item.settings)).toBe(true);
  expect(templateProblems(result!.template)).toEqual([]);
});

it('缺少中間迴路時，迴路數算到最後一台', () => {
  const [result] = derive(
    site(
      ['a', 'b', 'c'].map((id) => device(id, id)),
      [point('a', '值', 0), point('b', '值', 10), point('c', '值', 30)],
    ),
  );
  expect(result!.template).toMatchObject({ loops: 4, loopStride: 10 });
});

it('警報、狀態文字、反向、歷史儲存與關聯點位存進檔案後，建立的設備設定相同', () => {
  const data = site(
    [device('e', '水泵 1', { runPointId: 'e-運轉' })],
    [
      point('e', '運轉', 10, {
        decode: { kind: 'registerBit', bit: 0 },
        offText: '停止',
        onText: '運轉',
      }),
      point('e', '故障', 10, {
        decode: { kind: 'registerBit', bit: 1, invert: true },
        offText: '正常',
        onText: '故障',
        alarm: {
          enabled: true,
          condition: 'on',
          threshold: '',
          text: '重大-機房-水泵 1-故障',
          level: '重大',
          armingSwitch: true,
        },
      }),
      point('e', '啟停', 20, {
        writable: true,
        feedbackPointId: 'e-運轉',
        decode: {
          kind: 'codeMap',
          codes: [
            { code: '0', text: '停止' },
            { code: '1', text: '啟動', on: true },
          ],
        },
      }),
      point('e', '流量', 30, {
        unit: 'm³/h',
        history: { periodSec: 60, changeBy: 2 },
        decode: {
          ...defaultNumber,
          multiplier: 0.5,
          decimalsSource: address(31).id,
        },
      }),
      point('e', '模式', 0, {
        addressId: 'coil0',
        decode: {
          kind: 'bitCombo',
          otherAddressIds: ['coil1'],
          states: [
            { code: '00', text: '停用' },
            { code: '01', text: '自動', level: '提示' },
          ],
        },
      }),
    ],
    [address(0, 'coil'), address(1, 'coil')],
  );
  const [result] = derive(data);
  expect(templateProblems(result!.template)).toEqual([]);

  const file = parseTemplateFile(toTemplateFile(result!.template), () => 't');
  if (!file.ok) throw new Error(file.problems.join());
  expect(file.template).toEqual(result!.template);

  const addresses = moduleAddresses(file.template, [1]);
  expect(addresses).toContainEqual({ area: 'holdingRegister', offset: 31 });
  expect(addresses).toHaveLength(
    new Set(addresses.map((a) => a.area + ':' + a.offset)).size,
  );
  const { data: created, ref } = build(file.template, [1], '水泵 9');
  const byName = Object.fromEntries(
    created.points.map((item) => [item.pointName, item]),
  );
  expect(created.equipment[0]!.runPointId).toBe(byName['運轉']!.id);
  expect(byName['運轉']!.addressId).toBe(byName['故障']!.addressId);
  expect(byName['故障']).toMatchObject({
    decode: { kind: 'registerBit', bit: 1, invert: true },
    offText: '正常',
    onText: '故障',
    alarm: {
      level: '重大',
      text: '重大-機房-水泵 9-故障',
      armingSwitch: true,
    },
  });
  expect(byName['啟停']).toMatchObject({
    writable: true,
    feedbackPointId: byName['運轉']!.id,
    decode: data.points[2]!.decode,
  });
  expect(byName['流量']).toMatchObject({
    unit: 'm³/h',
    history: { periodSec: 60, changeBy: 2 },
    decode: { multiplier: 0.5 },
  });
  const flow = byName['流量']!.decode;
  expect(flow.kind === 'number' && ref(flow.decimalsSource!)).toBe(
    'holdingRegister:31',
  );
  const mode = byName['模式']!.decode;
  expect(mode.kind === 'bitCombo' && mode.otherAddressIds.map(ref)).toEqual([
    'coil:1',
  ]);
  expect(mode).toMatchObject({
    states: [
      { code: '00', text: '停用' },
      { code: '01', text: '自動', level: '提示' },
    ],
  });
});

it('自訂的警報文字沒有設備或頁面名稱時保留', () => {
  const alarm = {
    enabled: true,
    condition: 'high' as const,
    threshold: '80',
    text: '溫度過高，請通知廠商',
    level: '一般' as const,
  };
  const [result] = derive(
    site([device('e', '水泵 1')], [point('e', '溫度', 0, { alarm })]),
  );
  const { data } = build(result!.template, [1], '水泵 9');
  expect(data.points[0]!.alarm).toEqual(alarm);
});

it.each([
  ['隨迴路位移', 15, 'holdingRegister:15'],
  ['各迴路共用', 5, 'holdingRegister:5'],
])('倍率來源%s', (_, secondSource, expected) => {
  const value = (id: string, offset: number, source: number) =>
    point(id, '電量', offset, {
      decode: { ...defaultNumber, multiplierSource: address(source).id },
    });
  const [result] = derive(
    site(
      [device('a', 'a'), device('b', 'b')],
      [value('a', 0, 5), value('b', 10, secondSource)],
    ),
  );
  expect(result!.notes).toEqual([]);
  const { data, ref } = build(result!.template, [1, 2], '表{n}');
  const { decode } = data.points[1]!;
  expect(decode.kind === 'number' && ref(decode.multiplierSource!)).toBe(
    expected,
  );
});

it('排列不同的設備另列一種，並說明沒有帶入', () => {
  const results = derive(
    site(
      [device('w', '水泵'), device('a', '風機 1'), device('b', '風機 2')],
      [
        point('w', '壓力', 0),
        point('w', '流量', 1),
        point('a', '轉速', 10),
        point('b', '轉速', 20),
      ],
    ),
  );
  expect(results.map((item) => [item.equipment, item.template.loops])).toEqual([
    [['風機 1', '風機 2'], 2],
    [['水泵'], 1],
  ]);
  expect(results[0]!.notes).toEqual([
    '沒有帶入「水泵」：點位排列或位址間距與「風機 1」不同。',
  ]);
});

it('每台設備的位址交錯排列也能成為多個迴路', () => {
  const [result] = derive(
    site(
      ['a', 'b', 'c'].map((id) => device(id, id)),
      ['a', 'b', 'c'].flatMap((id, at) => [
        point(id, '運轉', at),
        point(id, '故障', at + 8),
      ]),
    ),
  );
  expect(result!.template).toMatchObject({ loops: 3, loopStride: 1 });
  expect(templateProblems(result!.template)).toEqual([]);
  expect(templateProblems({ ...result!.template, loops: 9 })).toHaveLength(1);
});

it('設定與第 1 迴路不同時說明以第 1 迴路為準', () => {
  const [result] = derive(
    site(
      [device('a', '風機 1'), device('b', '風機 2')],
      [point('a', '轉速', 0, { unit: 'rpm' }), point('b', '轉速', 10)],
    ),
  );
  expect(result!.template.points[0]!.unit).toBe('rpm');
  expect(result!.notes).toEqual([
    '「風機 2」的點位設定與「風機 1」不同，以「風機 1」為準。',
  ]);
});

it('BACnet 設備的名稱不帶 IP，其他模組的點位不帶入', () => {
  const bacnet: AddressSource = {
    id: 'm',
    protocol: 'bacnetIp',
    name: 'VRV 閘道 10.0.0.5',
    host: '10.0.0.5',
    port: 47808,
    online: true,
  };
  const [result] = derive(
    site(
      [device('e', '室內機')],
      [
        point('e', '室溫', 0, {
          addressId: 'analogInput3',
          decode: { kind: 'analog', decimals: 1 },
          unit: '°C',
        }),
        point('e', '外部', 0, { addressId: 'elsewhere' }),
      ],
      [
        address(3, 'analogInput'),
        { ...address(0), id: 'elsewhere', moduleId: 'other' },
      ],
      [bacnet],
    ),
  );
  expect(result!.template).toMatchObject({
    name: 'VRV 閘道',
    protocol: 'bacnet',
    points: [{ name: '室溫', area: 'analogInput', offset: 3, decimals: 1 }],
  });
  expect(result!.notes).toEqual([
    '「室內機」有 1 個點位在其他模組，沒有帶入。',
  ]);
  expect(JSON.stringify(result)).not.toContain('10.0.0.5');
});

it('沒有設備點位時沒有可用的內容', () =>
  expect(derive(site([], []))).toEqual([]));

it('其他設定不正確的檔案不可匯入', () => {
  const [result] = derive(
    site(
      [device('e', '水泵')],
      [point('e', '運轉', 0, { decode: { kind: 'registerBit', bit: 2 } })],
    ),
  );
  const file = JSON.parse(toTemplateFile(result!.template)) as {
    points: { settings: unknown }[];
  };
  for (const settings of ['x', {}, { decode: { mode: 'unknown' } }]) {
    file.points[0]!.settings = settings;
    const parsed = parseTemplateFile(JSON.stringify(file), () => 't');
    expect(!parsed.ok && parsed.problems).toEqual(['第 1 點其他設定不正確']);
  }
});

it.each([
  [5, 16],
  [15, 6],
])('小數位與倍率分別使用第二迴路的位址 %i、%i', (decimals, multiplier) => {
  const value = (id: string, offset: number, d: number, m: number) =>
    point(id, '電量', offset, {
      decode: {
        ...defaultNumber,
        decimalsSource: address(d).id,
        multiplierSource: address(m).id,
      },
    });
  const [result] = derive(
    site(
      [device('a', 'a'), device('b', 'b')],
      [value('a', 0, 5, 6), value('b', 10, decimals, multiplier)],
    ),
  );
  const file = parseTemplateFile(toTemplateFile(result!.template), () => 't');
  if (!file.ok) throw Error(file.problems.join());
  const { data, ref } = build(file.template, [1, 2], '表{n}');
  const { decode } = data.points[1]!;
  expect(decode.kind === 'number' && ref(decode.decimalsSource!)).toBe(
    'holdingRegister:' + decimals,
  );
  expect(decode.kind === 'number' && ref(decode.multiplierSource!)).toBe(
    'holdingRegister:' + multiplier,
  );
  expect(result!.notes).toEqual([]);
});
