import { describe, expect, it } from 'vitest';
import {
  aggregateStatus,
  connectionLabel,
  formatSerial,
  timingLabel,
  toConnection,
  toDraft,
  validateConnection,
  withTiming,
  withTransport,
  type ConnectionDraft,
  type ModbusConnection,
} from './communication';

const tcp = (id: string, host: string, port: number): ModbusConnection => ({
  id,
  transport: 'tcp',
  host,
  port,
  devices: [],
});

const rtu = (id: string, serialPort: string): ModbusConnection => ({
  id,
  transport: 'rtu',
  serialPort,
  baudRate: 9600,
  dataBits: 8,
  parity: 'none',
  stopBits: 1,
  devices: [],
});

const tcpDraft = (patch: Partial<ConnectionDraft> = {}): ConnectionDraft => ({
  transport: 'tcp',
  host: '192.168.10.20',
  port: '502',
  serialPort: '',
  baudRate: '9600',
  parity: 'none',
  stopBits: '1',
  timeoutMs: '1000',
  retries: '1',
  roundPauseMs: '100',
  retryAfterSeconds: '10',
  requestPauseMs: '0',
  ...patch,
});

const rtuDraft = (patch: Partial<ConnectionDraft> = {}) =>
  tcpDraft({ transport: 'rtu', serialPort: 'COM3', ...patch });

describe('validateConnection', () => {
  it('合法的 TCP 與 RTU 沒有錯誤', () => {
    expect(validateConnection(tcpDraft(), [])).toEqual({});
    expect(validateConnection(rtuDraft(), [])).toEqual({});
  });

  it('TCP IP 不可空白、連接埠須為 1–65535', () => {
    expect(validateConnection(tcpDraft({ host: '' }), []).host).toBeDefined();
    for (const port of ['0', '65536', 'abc', '1.5'])
      expect(validateConnection(tcpDraft({ port }), []).port).toBeDefined();
  });

  it('TCP IP 與連接埠組合不可重複，忽略大小寫，編輯自己不算重複', () => {
    const existing = [tcp('a', 'GW.local', 502)];
    expect(
      validateConnection(tcpDraft({ host: 'gw.local' }), existing).host,
    ).toBe('gw.local:502 已被其他連線使用');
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
    ).toBe('COM3 已被其他連線使用');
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

describe('connectionLabel', () => {
  it('TCP 以 IP 與連接埠、RTU 以序列埠辨識連線', () => {
    expect(connectionLabel(tcp('a', '192.168.10.20', 502))).toBe(
      '192.168.10.20:502',
    );
    expect(connectionLabel(rtu('b', 'COM3'))).toBe('COM3');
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

describe('每輪間隔', () => {
  it('新增 TCP 預設 100 毫秒，切換為序列線時改為 0，改過的值保留', () => {
    const empty = toDraft();
    expect(empty.roundPauseMs).toBe('100');
    expect(withTransport(empty, 'rtu').roundPauseMs).toBe('0');
    expect(
      withTransport({ ...empty, roundPauseMs: '250' }, 'rtu').roundPauseMs,
    ).toBe('250');
  });

  it('須為 0–60000 毫秒的整數', () => {
    for (const roundPauseMs of ['70000', '-1', '1.5', '']) {
      expect(
        validateConnection(tcpDraft({ roundPauseMs }), []).roundPauseMs,
      ).toBe('每輪間隔須為 0–60000 毫秒的整數');
    }
    expect(validateConnection(tcpDraft({ roundPauseMs: '0' }), [])).toEqual({});
    expect(
      toConnection(tcpDraft({ roundPauseMs: '0' }), 'a').roundPauseMs,
    ).toBe(0);
  });

  it('連線表只在改過預設值時附上間隔', () => {
    const connection = tcp('a', 'x', 502);
    expect(withTiming('502', { ...connection, roundPauseMs: 100 })).toBe('502');
    expect(withTiming('502', { ...connection, roundPauseMs: 0 })).toBe(
      '502｜間隔 0 毫秒',
    );
  });
});

describe('斷線後再試與詢問間隔', () => {
  it('新增時預設 10 秒與 0 毫秒，儲存為數字', () => {
    expect(toDraft()).toMatchObject({
      retryAfterSeconds: '10',
      requestPauseMs: '0',
    });
    expect(
      toConnection(
        tcpDraft({ retryAfterSeconds: '30', requestPauseMs: '50' }),
        'a',
      ),
    ).toMatchObject({ retryAfterSeconds: 30, requestPauseMs: 50 });
  });

  it('須為 1–3600 秒與 0–5000 毫秒的整數', () => {
    for (const retryAfterSeconds of ['0', '3601', '1.5', ''])
      expect(
        validateConnection(tcpDraft({ retryAfterSeconds }), [])
          .retryAfterSeconds,
      ).toBe('斷線後多久再試須為 1–3600 秒的整數');
    for (const requestPauseMs of ['-1', '5001', ''])
      expect(
        validateConnection(tcpDraft({ requestPauseMs }), []).requestPauseMs,
      ).toBe('每次詢問間隔須為 0–5000 毫秒的整數');
  });

  it('連線表只在改過預設值時附上', () => {
    const connection = tcp('a', 'x', 502);
    expect(
      withTiming('502', {
        ...connection,
        retryAfterSeconds: 10,
        requestPauseMs: 0,
      }),
    ).toBe('502');
    expect(
      withTiming('502', {
        ...connection,
        retryAfterSeconds: 60,
        requestPauseMs: 50,
      }),
    ).toBe('502｜斷線後 60 秒再試｜詢問間隔 50 毫秒');
  });
});

describe('逾時與重試', () => {
  it('未填時使用預設 1000 毫秒、重試 1 次', () => {
    const connection = toConnection(tcpDraft(), 'a');
    expect(connection.timeoutMs).toBe(1000);
    expect(connection.retries).toBe(1);
    expect(toDraft(tcp('b', 'x', 502))).toMatchObject({
      timeoutMs: '1000',
      retries: '1',
    });
  });

  it('逾時須為 100–10000 毫秒、重試須為 0–5 次', () => {
    expect(
      validateConnection(tcpDraft({ timeoutMs: '50', retries: '6' }), []),
    ).toEqual({
      timeoutMs: '逾時須為 100–10000 毫秒的整數',
      retries: '重試須為 0–5 次',
    });
    expect(
      validateConnection(rtuDraft({ timeoutMs: '3000', retries: '0' }), []),
    ).toEqual({});
  });

  it('保存填入的值並顯示摘要', () => {
    const connection = toConnection(
      tcpDraft({ timeoutMs: '2500', retries: '3' }),
      'a',
    );
    expect(timingLabel(connection)).toBe('2500 毫秒｜重試 3');
    expect(timingLabel(tcp('b', 'x', 502))).toBe('1000 毫秒｜重試 1');
  });

  it('連線表只在改過預設值時附上逾時與重試，避免多一欄', () => {
    expect(withTiming('502', tcp('a', 'x', 502))).toBe('502');
    expect(withTiming('502', { ...tcp('a', 'x', 502), retries: 3 })).toBe(
      '502｜1000 毫秒｜重試 3',
    );
  });
});
