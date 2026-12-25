import { describe, expect, it } from 'vitest';
import {
  buildRows,
  canToggleCommunication,
  parseStatus,
  reasonText,
  summarize,
  type CommReason,
  type ServerBacnetDevice,
  type CommState,
  type ServerConnection,
  type ServerModule,
} from './comm-status';

const mod = (
  id: string,
  state: CommState,
  extra: Partial<ServerModule> = {},
): ServerModule => ({
  id,
  name: `模組${id}`,
  unitId: 1,
  enabled: state !== 'disabled',
  state,
  reason: null,
  since: null,
  lastSuccessAt: null,
  ...extra,
});
const tcp = (
  id: string,
  state: CommState,
  modules: ServerModule[],
  extra: Partial<ServerConnection> = {},
): ServerConnection => ({
  id,
  transport: 'tcp',
  host: `10.0.0.${id.length}`,
  port: 502,
  serialPort: null,
  enabled: state !== 'disabled',
  state,
  reason: null,
  since: null,
  lastSuccessAt: null,
  abnormalModules: 0,
  modules,
  ...extra,
});
const bacnet = (
  id: string,
  extra: Partial<ServerBacnetDevice> = {},
): ServerBacnetDevice => ({
  id,
  name: `BACnet ${id}`,
  host: '10.0.0.9',
  port: 47808,
  enabled: true,
  state: 'unknown',
  reason: null,
  since: null,
  lastSuccessAt: null,
  ...extra,
});

describe('異常原因文字', () => {
  it.each<[CommReason, string]>([
    [{ kind: 'connectionFailed' }, '連線失敗（無法連到設備）'],
    [{ kind: 'timeout' }, '連線逾時（設備沒有回應）'],
    [
      { kind: 'modbusException', exceptionCode: 2 },
      'Modbus 通信異常：例外碼 02 位址不存在',
    ],
    [
      { kind: 'modbusException', exceptionCode: 4 },
      'Modbus 通信異常：例外碼 04 設備故障',
    ],
    [
      { kind: 'modbusException', exceptionCode: 11 },
      'Modbus 通信異常：例外碼 11',
    ],
    [
      { kind: 'partialFailure', failedCount: 1, totalCount: 4 },
      '部分點位異常 1/4',
    ],
  ])('%j', (reason, expected) => {
    expect(reasonText(reason)).toBe(expected);
  });
});

describe('伺服器回應解析', () => {
  it('欄位與原因照伺服器內容轉成型別明確的資料', () => {
    const [connection] = parseStatus({
      connections: [
        {
          id: 'c1',
          transport: 'rtu',
          host: null,
          port: null,
          serialPort: 'COM3',
          enabled: true,
          state: 'abnormal',
          reason: { kind: 'timeout' },
          since: '2026-12-24T01:00:00Z',
          lastSuccessAt: null,
          abnormalModules: 1,
          modules: [
            {
              id: 'm1',
              name: '電表',
              unitId: 10,
              enabled: true,
              state: 'abnormal',
              reason: { kind: 'modbusException', exceptionCode: 2 },
              since: '2026-12-24T01:00:00Z',
              lastSuccessAt: '2026-12-24T00:59:00Z',
            },
          ],
        },
      ],
    }).connections;
    expect(connection).toMatchObject({
      transport: 'rtu',
      serialPort: 'COM3',
      reason: { kind: 'timeout' },
      abnormalModules: 1,
    });
    expect(connection.modules[0]).toMatchObject({
      unitId: 10,
      reason: { kind: 'modbusException', exceptionCode: 2 },
    });
  });

  it('格式不符時視為沒有資料，未知狀態以狀態未知處理', () => {
    expect(parseStatus(null)).toEqual({ connections: [], bacnetDevices: [] });
    expect(parseStatus({ connections: 'x' }).connections).toEqual([]);
    expect(
      parseStatus({ bacnetDevices: [{ id: 'b', reason: { kind: 'timeout' } }] })
        .bacnetDevices[0],
    ).toMatchObject({
      state: 'unknown',
      enabled: true,
      reason: { kind: 'timeout' },
    });
    const [connection] = parseStatus({
      connections: [{ id: 'c', state: 'weird', modules: [{ id: 'm' }] }],
    }).connections;
    expect(connection.state).toBe('unknown');
    expect(connection.modules[0].state).toBe('unknown');
  });
});

describe('通訊狀態列', () => {
  it('連線名稱與說明依傳輸方式；異常列附原因與時間，非異常不顯示', () => {
    const rows = buildRows(
      [
        tcp('c1', 'abnormal', [
          mod('a', 'abnormal', {
            reason: { kind: 'modbusException', exceptionCode: 2 },
            since: '2026-12-24T01:00:00Z',
            lastSuccessAt: '2026-12-24T00:00:00Z',
          }),
          mod('b', 'normal', {
            reason: { kind: 'timeout' },
            since: '2026-12-24T01:00:00Z',
          }),
        ]),
        {
          ...tcp('c2', 'normal', []),
          transport: 'rtu',
          host: null,
          port: null,
          serialPort: 'COM3',
        },
      ],
      [],
    );
    const bad = rows.find((row) => row.id === 'c1')!;
    expect(bad.name).toBe('10.0.0.2:502');
    expect(bad.detail).toBe('Modbus TCP');
    expect(rows.find((row) => row.id === 'c2')).toMatchObject({
      name: 'COM3',
      detail: 'Modbus RTU',
    });
    const [first, second] = bad.modules;
    expect(first).toMatchObject({
      id: 'a',
      reason: 'Modbus 通信異常：例外碼 02 位址不存在',
      since: '2026-12-24T01:00:00Z',
      lastSuccessAt: '2026-12-24T00:00:00Z',
      detail: '站號 1',
    });
    expect(second).toMatchObject({ id: 'b', reason: null, since: null });
  });

  it('連線異常但沒有單一原因時，說明異常模組個數', () => {
    const [row] = buildRows(
      [tcp('c1', 'abnormal', [], { abnormalModules: 2 })],
      [],
    );
    expect(row.reason).toBe('2 個模組通訊異常');
  });

  it('連線停用時模組不可單獨恢復', () => {
    const [row] = buildRows(
      [
        tcp('c1', 'disabled', [mod('a', 'disabled', { enabled: true })], {
          enabled: false,
        }),
      ],
      [],
    );
    expect(row.modules[0].lockedByParent).toBe(true);
    expect(row.lockedByParent).toBe(false);
  });

  it('BACnet 設備單獨成列，顯示位址、原因與時間', () => {
    const rows = buildRows(
      [],
      [
        bacnet('b1', {
          state: 'abnormal',
          reason: { kind: 'deviceError' },
          since: '2026-12-25T01:00:00Z',
        }),
      ],
    );
    expect(rows).toEqual([
      expect.objectContaining({
        kind: 'bacnet',
        detail: 'BACnet 10.0.0.9:47808',
        state: 'abnormal',
        reason: '設備回應錯誤',
        since: '2026-12-25T01:00:00Z',
        lockedByParent: false,
        modules: [],
      }),
    ]);
  });

  it('異常的連線與模組排在最前面，已停用排最後', () => {
    const rows = buildRows(
      [
        tcp('ok', 'normal', [mod('m1', 'normal')]),
        tcp('off', 'disabled', [mod('m2', 'disabled')]),
        tcp('bad', 'abnormal', [
          mod('m3', 'normal'),
          mod('m4', 'normal'),
          mod('m5', 'abnormal'),
        ]),
      ],
      [],
    );
    expect(rows.map((r) => r.id)).toEqual(['bad', 'ok', 'off']);
    expect(rows[0].modules.map((m) => m.id)).toEqual(['m5', 'm3', 'm4']);
  });
});

describe('摘要計數', () => {
  it('連線與模組都計入，並分開統計未知', () => {
    const rows = buildRows(
      [
        tcp('c1', 'abnormal', [mod('a', 'normal'), mod('b', 'abnormal')]),
        tcp('c2', 'disabled', [mod('c', 'disabled')]),
      ],
      [bacnet('x')],
    );
    expect(summarize(rows)).toEqual({
      normal: 1,
      abnormal: 2,
      disabled: 2,
      unknown: 1,
    });
  });

  it('沒有任何設備時全部為 0', () => {
    expect(summarize([])).toEqual({
      normal: 0,
      abnormal: 0,
      disabled: 0,
      unknown: 0,
    });
  });
});

describe('停用與恢復的權限', () => {
  it('工程人員與可控制的操作員可以，唯讀與未登入不可以', () => {
    expect(
      canToggleCommunication({ canEngineer: true, canControl: true }),
    ).toBe(true);
    expect(
      canToggleCommunication({ canEngineer: false, canControl: true }),
    ).toBe(true);
    expect(
      canToggleCommunication({ canEngineer: false, canControl: false }),
    ).toBe(false);
    expect(canToggleCommunication(undefined)).toBe(false);
    expect(canToggleCommunication(null)).toBe(false);
  });
});
