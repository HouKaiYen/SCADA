import { describe, expect, it } from 'vitest';
import type { IoPoint } from '../model/equipment';
import { codeIcon } from './use-equipment-device';

const mode = {
  id: 'mode',
  decode: {
    kind: 'bitField',
    startBit: 11,
    length: 5,
    codes: [
      { code: '0', text: '空白' },
      { code: '8', text: '火災管制', icon: 'fire' },
      { code: '31', text: '自動運轉' },
    ],
  },
} as unknown as IoPoint;

describe('代碼對照的圖示', () => {
  it('目前代碼有指定圖示時使用該圖示', () => {
    expect(codeIcon(mode, 8)).toBe('fire');
    expect(codeIcon(mode, '8')).toBe('fire');
  });

  it('代碼沒有指定圖示或不在代碼表時沿用點位圖示（回傳 undefined）', () => {
    expect(codeIcon(mode, 31)).toBeUndefined();
    expect(codeIcon(mode, 99)).toBeUndefined();
  });
});

describe('兩個代碼時自選哪個是開', async () => {
  const { onOffCodes } = await import('../model/equipment');
  const { codeControl } = await import('../model/code-control');
  const { isOnValue } = await import('../model/simulation');
  const power = (codes: { code: string; text: string; on?: boolean }[]) =>
    ({
      id: 'power',
      writable: true,
      decode: { kind: 'codeMap', codes },
    }) as unknown as IoPoint;

  it('沒有選時沿用第二個代碼為開', () => {
    const point = power([
      { code: '0', text: '關機' },
      { code: '1', text: '開機' },
    ]);
    expect(codeControl(point)).toMatchObject({
      on: { code: '1' },
      off: { code: '0' },
    });
    expect(isOnValue(point, 1)).toBe(true);
  });

  it('0=開時，開關的開寫入 0，讀到 0 視為運轉', () => {
    const point = power([
      { code: '0', text: '開機', on: true },
      { code: '1', text: '關機' },
    ]);
    expect(codeControl(point)).toMatchObject({
      kind: 'switch',
      on: { code: '0', text: '開機' },
      off: { code: '1', text: '關機' },
    });
    expect(isOnValue(point, 0)).toBe(true);
    expect(isOnValue(point, 1)).toBe(false);
  });

  it('不是兩個代碼時沒有開與關', () => {
    expect(onOffCodes([{ code: '0', text: 'a' }])).toBeUndefined();
  });
});

describe('代碼的圖示外觀', async () => {
  const { codeLook } = await import('./use-equipment-device');
  const { lookLabel } = await import('../model/icons');
  const fan = {
    id: 'fan',
    decode: {
      kind: 'codeMap',
      codes: [
        { code: '0', text: '停止', icon: 'fan', iconState: 'stopped' },
        { code: '1', text: '運轉', icon: 'fan', iconState: 'running' },
      ],
    },
  } as unknown as IoPoint;

  it('每個代碼可選同一圖示的不同外觀', () => {
    expect(codeLook(fan, 0)).toEqual({ kind: 'fan', state: 'stopped' });
    expect(codeLook(fan, 1)).toEqual({ kind: 'fan', state: 'running' });
  });

  it('外觀名稱取自雙狀態圖示的文字', () => {
    expect(lookLabel('fan', 'stopped')).toBe('停止');
    expect(lookLabel('fan', 'running')).toBe('運轉');
  });
});
