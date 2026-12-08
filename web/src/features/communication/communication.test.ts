import { describe, expect, it } from 'vitest';
import {
  aggregateStatus,
  formatSerial,
  validateConnection,
  type ConnectionDraft,
  type ModbusConnection,
} from './communication';

const tcp = (
  id: string,
  host: string,
  port: number,
  name = id,
): ModbusConnection => ({
  id,
  name,
  transport: 'tcp',
  host,
  port,
  devices: [],
});

const rtu = (id: string, serialPort: string): ModbusConnection => ({
  id,
  name: id,
  transport: 'rtu',
  serialPort,
  baudRate: 9600,
  dataBits: 8,
  parity: 'none',
  stopBits: 1,
  devices: [],
});

const tcpDraft = (patch: Partial<ConnectionDraft> = {}): ConnectionDraft => ({
  name: '閘道',
  transport: 'tcp',
  host: '192.168.10.20',
  port: '502',
  serialPort: '',
  baudRate: '9600',
  parity: 'none',
  stopBits: '1',
  ...patch,
});

const rtuDraft = (patch: Partial<ConnectionDraft> = {}) =>
  tcpDraft({ transport: 'rtu', serialPort: 'COM3', ...patch });

describe('validateConnection', () => {
  it('合法的 TCP 與 RTU 沒有錯誤', () => {
    expect(validateConnection(tcpDraft(), [])).toEqual({});
    expect(validateConnection(rtuDraft(), [])).toEqual({});
  });

  it('盤名不可空白', () => {
    expect(validateConnection(tcpDraft({ name: ' ' }), []).name).toBe(
      '盤名不可空白',
    );
  });

  it('TCP 主機不可空白、連接埠須為 1–65535', () => {
    expect(validateConnection(tcpDraft({ host: '' }), []).host).toBeDefined();
    for (const port of ['0', '65536', 'abc', '1.5'])
      expect(validateConnection(tcpDraft({ port }), []).port).toBeDefined();
  });

  it('TCP 主機與連接埠組合不可重複，忽略大小寫，編輯自己不算重複', () => {
    const existing = [tcp('a', 'GW.local', 502)];
    expect(
      validateConnection(tcpDraft({ host: 'gw.local' }), existing).host,
    ).toBe('gw.local:502 已被「a」使用');
    expect(
      validateConnection(tcpDraft({ host: 'gw.local' }), existing, existing[0])
        .host,
    ).toBeUndefined();
  });

  it('RTU 序列埠須為 COM{n} 且不可重複', () => {
    expect(
      validateConnection(rtuDraft({ serialPort: 'COM0' }), []).serialPort,
    ).toBeDefined();
    expect(
      validateConnection(rtuDraft({ serialPort: 'com3' }), [rtu('b', 'COM3')])
        .serialPort,
    ).toBe('COM3 已被「b」使用');
  });

  it('RTU 鮑率須為正整數，同位元與停止位元須為允許值', () => {
    expect(
      validateConnection(rtuDraft({ baudRate: '0' }), []).baudRate,
    ).toBeDefined();
    expect(
      validateConnection(rtuDraft({ parity: 'mark' }), []).parity,
    ).toBeDefined();
    expect(
      validateConnection(rtuDraft({ stopBits: '3' }), []).stopBits,
    ).toBeDefined();
  });

  it('編輯時不可變更通訊類型', () => {
    const original = tcp('a', 'gw', 502);
    expect(validateConnection(rtuDraft(), [original], original).transport).toBe(
      '建立後不可變更通訊類型',
    );
  });
});

describe('aggregateStatus', () => {
  it('依點位品質彙總', () => {
    expect(aggregateStatus([])).toBe('noData');
    expect(aggregateStatus([{ good: 3, lost: 0 }])).toBe('online');
    expect(aggregateStatus([{ good: 0, lost: 2 }])).toBe('offline');
    expect(
      aggregateStatus([
        { good: 2, lost: 0 },
        { good: 0, lost: 2 },
      ]),
    ).toBe('partial');
    expect(aggregateStatus([{ good: 0, lost: 0 }])).toBe('noData');
  });
});

describe('formatSerial', () => {
  it('以鮑率與 8N1 形式表示串列參數', () => {
    expect(formatSerial({ baudRate: 9600, parity: 'none', stopBits: 1 })).toBe(
      '9600 8N1',
    );
    expect(formatSerial({ baudRate: 19200, parity: 'even', stopBits: 2 })).toBe(
      '19200 8E2',
    );
  });
});
