import { describe, expect, it } from 'vitest';
import { cardPoints, summarizeDevice } from './device-status';
import type { FloorDevice, FloorPoint } from './types';

const run = (state: 'running' | 'stopped', extra: Partial<FloorPoint> = {}) =>
  ({
    id: 'run',
    code: 'DI-01',
    label: '運轉',
    value: state === 'running' ? '運轉中' : '停止',
    level: 'normal',
    kind: 'fan',
    state,
    ...extra,
  }) satisfies FloorPoint;

const fault = (alarm: boolean, extra: Partial<FloorPoint> = {}) =>
  ({
    id: 'fault',
    code: 'DI-02',
    label: '故障',
    value: alarm ? '故障' : '正常',
    level: alarm ? 'alarm' : 'normal',
    kind: alarm ? 'fault' : 'normal',
    ...extra,
  }) satisfies FloorPoint;

function device(points: FloorPoint[], extra: Partial<FloorDevice> = {}) {
  return {
    id: 'EF-01',
    label: '排風機',
    kind: 'fan',
    x: 50,
    y: 50,
    primaryPointId: 'run',
    points,
    ...extra,
  } satisfies FloorDevice;
}

describe('summarizeDevice', () => {
  it('運轉中故障時圖示維持運轉，只加警報框與未確認記號', () => {
    const summary = summarizeDevice(device([run('running'), fault(true)]));
    expect(summary.icon).toEqual({ kind: 'fan', state: 'running' });
    expect(summary.frame).toBe('unacknowledged');
    expect(summary.badge).toEqual({ type: 'unacknowledged' });
  });

  it('全部正常時沒有警報框與記號', () => {
    const summary = summarizeDevice(device([run('stopped'), fault(false)]));
    expect(summary.icon).toEqual({ kind: 'fan', state: 'stopped' });
    expect(summary.frame).toBeUndefined();
    expect(summary.badge).toBeNull();
  });

  it('兩個以上點位異常時顯示異常點位數', () => {
    const summary = summarizeDevice(
      device([
        run('stopped'),
        fault(true),
        {
          id: 'level',
          code: 'DI-13',
          label: '低水位',
          value: '低水位',
          level: 'alarm',
          kind: 'waterLevel',
          state: 'water-low',
        },
      ]),
    );
    expect(summary.badge).toEqual({
      type: 'count',
      value: 2,
      tone: 'unacknowledged',
    });
  });

  it('異常點位數包含離線點位', () => {
    const summary = summarizeDevice(
      device([
        run('running'),
        fault(true),
        { ...fault(false), id: 'rh', label: '濕度', level: 'offline' },
      ]),
    );
    expect(summary.badge).toEqual({
      type: 'count',
      value: 2,
      tone: 'unacknowledged',
    });
  });

  it('所有警報都已確認時記號與警報框改為已確認', () => {
    const summary = summarizeDevice(
      device([run('running'), fault(true, { ack: 'acknowledged' })]),
    );
    expect(summary.frame).toBe('acknowledged');
    expect(summary.badge).toEqual({ type: 'acknowledged' });
  });

  it('只有一個點位離線時顯示離線記號且沒有警報框', () => {
    const summary = summarizeDevice(
      device([run('running'), { ...fault(false), level: 'offline' }]),
    );
    expect(summary.frame).toBeUndefined();
    expect(summary.badge).toEqual({ type: 'offline' });
    expect(summary.icon.state).toBe('running');
  });

  it('所有點位的通訊都停用時顯示停用記號；只停用一部分則不顯示', () => {
    const off = { level: 'disabled' as const };
    expect(
      summarizeDevice(device([run('stopped', off), fault(false, off)])).badge,
    ).toEqual({ type: 'disabled' });
    expect(
      summarizeDevice(device([run('running'), fault(false, off)])).badge,
    ).toBeNull();
  });

  it('多點位設備的回授離線時圖示不改為離線', () => {
    const summary = summarizeDevice(
      device([run('running', { level: 'offline' }), fault(false)]),
    );
    expect(summary.icon).toEqual({ kind: 'fan', state: 'stopped' });
  });

  it('沒有運轉回授的設備圖示顯示停止', () => {
    const summary = summarizeDevice(
      device([fault(false)], {
        primaryPointId: undefined,
        iconSource: 'device',
      }),
    );
    expect(summary.icon).toEqual({ kind: 'fan', state: 'stopped' });
  });

  it('單一點位的標記顯示該點位本身的狀態圖示', () => {
    const leak: FloorPoint = {
      id: 'leak',
      code: 'WL-01',
      label: '漏水',
      value: '漏水警報',
      level: 'alarm',
      kind: 'waterLeak',
      state: 'fault',
    };
    const summary = summarizeDevice(
      device([leak], { kind: 'waterLeak', primaryPointId: undefined }),
    );
    expect(summary.icon).toEqual({ kind: 'waterLeak', state: 'fault' });
    expect(summary.badge).toEqual({ type: 'unacknowledged' });
  });

  it('單一點位離線時圖示顯示離線', () => {
    const summary = summarizeDevice(
      device([{ ...fault(false), kind: 'infrared', level: 'offline' }], {
        primaryPointId: undefined,
      }),
    );
    expect(summary.icon).toEqual({ kind: 'infrared', state: 'offline' });
  });
});

describe('cardPoints', () => {
  const sos: FloorPoint = {
    id: 'sos',
    code: 'IC-SOS-01',
    label: '緊急求救',
    value: '未確認警報',
    level: 'alarm',
    kind: 'sos',
  };
  const door: FloorPoint = {
    id: 'door',
    code: 'IC-DOOR-01',
    label: '大門門位',
    value: '關閉',
    level: 'normal',
    kind: 'doorClosed',
  };

  it('一般設備列出所有點位', () => {
    expect(cardPoints(device([door, sos]))).toEqual([door, sos]);
  });

  it('警報時只列警報點位的設備，警報期間只列警報點位', () => {
    expect(cardPoints(device([door, sos], { alarmOnly: true }))).toEqual([sos]);
  });

  it('警報時只列警報點位的設備，沒有警報時列出所有點位', () => {
    expect(
      cardPoints(
        device([door, { ...sos, level: 'normal' }], { alarmOnly: true }),
      ),
    ).toHaveLength(2);
  });
});
