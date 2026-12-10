import { describe, expect, it } from 'vitest';
import {
  bacnetDecode,
  generateObjects,
  parseObjectImport,
  validateBacnetDevice,
} from './bacnet';
import { parseObject } from './bacnet-objects';
import {
  addressRef,
  canWrite,
  emptyAlarm,
  isBitArea,
  isNumeric,
  isRegister,
  newPoint,
  pointProblem,
  replaceAddress,
  type Area,
  type BacnetDevice,
  type IoAddress,
  type IoData,
  type IoPoint,
} from './io';
import { displayValue } from './simulation';

const object = <T extends Area>(
  area: T,
  offset: number,
): IoAddress & { area: T } => ({
  id: `${area}-${offset}`,
  moduleId: 'ch-01',
  area,
  offset,
  note: '',
});
const dataOf = (addresses: IoAddress[], points: IoPoint[] = []): IoData => ({
  modules: [],
  addresses,
  equipment: [
    { id: 'e', name: '冰水主機', subsystemId: 'hvac', floorId: '1F' },
  ],
  points,
});

describe('BACnet 物件寫法', () => {
  it.each([
    ['AI-3', 'analogInput', 3],
    ['ai3', 'analogInput', 3],
    ['AV:12', 'analogValue', 12],
    ['BO 0', 'binaryOutput', 0],
    ['analog-input 3', 'analogInput', 3],
    ['Multi-State Value_2', 'multiStateValue', 2],
    ['MV-1', 'multiStateValue', 1],
    ['MSI-4194302', 'multiStateInput', 4194302],
  ])('%s', (text, area, offset) => {
    expect(parseObject(text)).toEqual({ area, offset });
  });

  it.each(['XX-1', 'AI', '3', '', 'AI-4194303', '40001'])(
    '拒絕「%s」',
    (text) => {
      expect(parseObject(text)).toBeUndefined();
    },
  );

  it('以「類型-編號」顯示', () => {
    expect(addressRef(object('analogInput', 3))).toBe('AI-3');
    expect(addressRef(object('multiStateValue', 1))).toBe('MSV-1');
  });
});

describe('加入物件', () => {
  it('依類型與編號範圍產生', () => {
    const result = generateObjects('m', 'binaryInput', '1', '16', '備註');
    expect(result.ok && result.addresses.map(addressRef)).toEqual(
      Array.from({ length: 16 }, (_, index) => `BI-${index + 1}`),
    );
    expect(result.ok && result.addresses[0].note).toBe('');
  });

  it('單一物件保留備註', () => {
    const result = generateObjects('m', 'analogInput', '0', '', ' 溫度 ');
    expect(result.ok && result.addresses).toEqual([
      { moduleId: 'm', area: 'analogInput', offset: 0, note: '溫度' },
    ]);
  });

  it.each([
    ['', ''],
    ['a', ''],
    ['1', '4194303'],
    ['5', '1'],
    ['1', '501'],
  ])('拒絕範圍 %s 到 %s', (from, to) => {
    expect(generateObjects('m', 'analogInput', from, to, '').ok).toBe(false);
  });

  it('匯入點表：略過標題並回報錯誤列', () => {
    const result = parseObjectImport(
      'm',
      '物件,備註\nAI:1,出水溫度\nanalog-value 2\t溫度設定\nXX-1',
    );
    expect(
      result.addresses.map((item) => [addressRef(item), item.note]),
    ).toEqual([
      ['AI-1', '出水溫度'],
      ['AV-2', '溫度設定'],
    ]);
    expect(result.errors).toEqual([{ line: 4, message: '物件「XX-1」不正確' }]);
  });

  it('第一列是寫錯的物件時仍回報，不當成標題', () => {
    expect(parseObjectImport('m', 'XX-1,溫度\nAI-1').errors).toHaveLength(1);
  });
});

describe('BACnet 設備驗證', () => {
  const facp: BacnetDevice = {
    id: 'facp',
    protocol: 'bacnetIp',
    name: 'FACP-01',
    host: '192.168.20.31',
    port: 47808,
    online: true,
  };
  const draft = { name: 'CH-02', host: '192.168.20.12', port: '47808' };

  it('合法設定沒有錯誤', () => {
    expect(validateBacnetDevice(draft, [facp])).toEqual({});
  });

  it('名稱、IP 與連接埠', () => {
    expect(
      Object.keys(
        validateBacnetDevice({ name: ' ', host: '192.168.20.256', port: '0' }, [
          facp,
        ]),
      ),
    ).toEqual(['name', 'host', 'port']);
    expect(
      validateBacnetDevice({ ...draft, host: 'chiller.local' }, []).host,
    ).toBeDefined();
  });

  it('IP 與連接埠的組合不可重複，編輯自己時除外', () => {
    const same = { ...draft, host: facp.host };
    expect(validateBacnetDevice(same, [facp]).host).toContain('FACP-01');
    expect(validateBacnetDevice({ ...same, port: '47809' }, [facp])).toEqual(
      {},
    );
    expect(validateBacnetDevice(same, [facp], facp.id)).toEqual({});
  });
});

describe('物件分配為點位', () => {
  it('輸入物件唯讀，輸出與值物件可寫入', () => {
    const areas: Area[] = ['binaryInput', 'analogInput', 'multiStateInput'];
    expect(areas.some(canWrite)).toBe(false);
    const writable: Area[] = [
      'binaryOutput',
      'binaryValue',
      'analogOutput',
      'analogValue',
      'multiStateOutput',
      'multiStateValue',
    ];
    expect(writable.every(canWrite)).toBe(true);
  });

  it('依物件類型決定解碼', () => {
    expect(isBitArea('binaryValue')).toBe(true);
    expect(isRegister('analogInput')).toBe(false);
    expect(isRegister('holdingRegister')).toBe(true);
    expect(bacnetDecode('binaryInput')).toEqual({ kind: 'bit' });
    expect(bacnetDecode('analogInput')).toEqual({
      kind: 'analog',
      decimals: 1,
    });
    expect(bacnetDecode('multiStateValue')).toEqual({
      kind: 'codeMap',
      codes: [{ code: '1', text: '' }],
    });
  });

  it('類比物件以工程值顯示並可設高低警報', () => {
    const decode = bacnetDecode('analogInput');
    const point = {
      ...newPoint(object('analogInput', 1), 'e', decode),
      unit: '℃',
    };
    expect(isNumeric(decode)).toBe(true);
    expect(point.alarm.condition).toBe('high');
    expect(displayValue(point, 7.23)).toBe('7.2 ℃');
  });

  it('多狀態代碼須自 1 起', () => {
    const address = object('multiStateValue', 1);
    const point = newPoint(address, 'e', bacnetDecode(address.area));
    expect(pointProblem(point, dataOf([address], [point]))).toBeUndefined();
    const zero: IoPoint = {
      ...point,
      decode: { kind: 'codeMap', codes: [{ code: '0', text: '停止' }] },
    };
    expect(pointProblem(zero, dataOf([address], [zero]))).toContain('自 1 起');
  });

  it('一個物件只能被一個點位使用', () => {
    const address = object('analogInput', 1);
    const first = newPoint(address, 'e', bacnetDecode(address.area));
    const second = newPoint(address, 'e', bacnetDecode(address.area));
    expect(pointProblem(second, dataOf([address], [first, second]))).toContain(
      '使用相同位址',
    );
  });
});

describe('更換位址', () => {
  const register = object('holdingRegister', 0);
  const setpoint: IoPoint = {
    ...newPoint(register, 'e', {
      kind: 'number',
      format: 'uint16',
      lowWordFirst: false,
      swapBytes: false,
      decimals: 0,
      multiplier: 1,
    }),
    pointName: '電流',
    unit: 'A',
    writable: true,
    feedbackPointId: 'f',
    alarm: { ...emptyAlarm, enabled: true, condition: 'low', threshold: '30' },
  };

  it('數值換成類比輸入：保留名稱、單位與門檻，改為唯讀', () => {
    const address = object('analogInput', 1);
    expect(
      replaceAddress(setpoint, address, bacnetDecode(address.area)),
    ).toEqual({
      ...setpoint,
      addressId: address.id,
      decode: { kind: 'analog', decimals: 1 },
      writable: false,
      feedbackPointId: undefined,
    });
  });

  it('數值換成二進位物件：警報條件與狀態文字改為數位', () => {
    const address = object('binaryValue', 1);
    const next = replaceAddress(setpoint, address, bacnetDecode(address.area));
    expect(next).toMatchObject({
      writable: true,
      offText: '關',
      onText: '開',
      alarm: { enabled: true, condition: 'on', threshold: '' },
    });
  });

  it('同一種解碼時保留原設定', () => {
    const point = newPoint(object('coil', 0), 'e', {
      kind: 'bit',
      invert: true,
    });
    const address = object('binaryInput', 1);
    expect(
      replaceAddress(point, address, bacnetDecode(address.area)).decode,
    ).toEqual({ kind: 'bit', invert: true });
  });
});
