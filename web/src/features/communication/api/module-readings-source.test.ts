import { describe, expect, it, vi } from 'vitest';
import {
  diagnosticScreen,
  lastReadAt,
  loadModuleReadings,
  mergeReadings,
  pushedReadings,
  readingsOf,
} from './module-readings-source';

const at = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 24, 1, 0, seconds)).toISOString();

describe('位址原始值快照與推送', () => {
  it('讀取模組全部位址的原始值、失敗原因與讀取時間', async () => {
    const GET = vi.fn(() =>
      Promise.resolve({
        data: [
          { addressId: 'a', readAt: at(1), value: 0 },
          {
            addressId: 'b',
            readAt: at(2),
            fault: { kind: 'exception', code: 2 },
          },
          { addressId: 'c', fault: { kind: 'disabled' } },
        ],
        response: new Response(),
      }),
    );
    const readings = await loadModuleReadings('m1', false, {
      GET,
    } as never);
    expect(GET).toHaveBeenCalledWith('/api/acquisition/modules/{id}/readings', {
      params: { path: { id: 'm1' } },
    });
    expect(readingsOf(readings)).toEqual({
      a: { value: 0 },
      b: { fault: { kind: 'exception', code: 2 } },
      c: { fault: { kind: 'disabled' } },
    });
    expect(lastReadAt(readings)).toBe(Date.parse(at(2)));
  });

  it('推送只覆蓋有變化的位址，較新的快照不被舊推送蓋掉', () => {
    const push = (second: number, addressId: string, value: number) =>
      pushedReadings({
        moduleId: 'm1',
        readAt: at(second),
        changes: [{ addressId, value }],
      });
    const snapshot = { ...push(5, 'a', 1), ...push(5, 'b', 2) };
    expect(readingsOf(mergeReadings(snapshot, push(8, 'a', 9)))).toEqual({
      a: { value: 9 },
      b: { value: 2 },
    });
    expect(readingsOf(mergeReadings(snapshot, push(3, 'a', 9))).a).toEqual({
      value: 1,
    });
  });

  it('沒有任何讀取時沒有上次讀取時間', () => {
    expect(lastReadAt({})).toBeUndefined();
  });

  it('訂閱展開中的模組，超過 4 個取最近展開者，沒有時不訂閱', () => {
    expect(diagnosticScreen([])).toBeNull();
    expect(diagnosticScreen(['a', 'b'])).toBe('diagnostic:a,b');
    expect(diagnosticScreen(['a', 'b', 'c', 'd', 'e'])).toBe(
      'diagnostic:b,c,d,e',
    );
  });
});

it('BACnet 設備的物件讀值由設備的路徑取得', async () => {
  const requested: string[] = [];
  const client = {
    GET: (path: string) => {
      requested.push(path);
      return Promise.resolve({
        data: [{ addressId: 'o1', readAt: '2026-12-25T01:00:00Z', value: 7.5 }],
        response: new Response(null, { status: 200 }),
      });
    },
  };
  const readings = await loadModuleReadings('b1', true, client as never);
  expect(requested).toEqual(['/api/acquisition/bacnet-devices/{id}/readings']);
  expect(readings.o1?.reading).toEqual({ value: 7.5 });
});
