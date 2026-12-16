import { describe, expect, it } from 'vitest';
import {
  binaryLook,
  iconSections,
  iconStateTexts,
  textsForIcon,
} from './icons';

describe('雙狀態圖示', () => {
  it('門、窗、鐵捲門：0 顯示關閉、1 顯示開啟', () => {
    expect(binaryLook('door', false)?.kind).toBe('doorClosed');
    expect(binaryLook('door', true)?.kind).toBe('door');
    expect(binaryLook('window', true)?.kind).toBe('windowOpen');
    expect(binaryLook('shutter', true)?.kind).toBe('shutterOpen');
  });

  it('電梯上行與下行各有圖示，值為 1 時顯示該方向', () => {
    expect(binaryLook('elevatorUp', true)).toEqual({
      kind: 'elevatorUp',
      state: 'going-up',
    });
    expect(binaryLook('elevatorDown', true)?.state).toBe('going-down');
    expect(binaryLook('elevatorUp', false)?.state).toBe('off');
    expect(iconStateTexts('elevatorDown')).toEqual(['—', '下行']);
  });

  it('設備使用自己的運轉外觀，偵測類觸發時不顯示為正常的綠色', () => {
    expect(binaryLook('fan', true)?.state).toBe('running');
    expect(binaryLook('alarmHorn', true)?.state).toBe('sounding');
    expect(binaryLook('light', true)?.state).toBe('on');
    expect(binaryLook('fault', true)?.state).toBe('fault');
    expect(binaryLook('waterLeak', true)?.state).toBe('fault');
  });

  it('選單分為雙狀態與單純圖示，每個圖示只出現一次', () => {
    const kinds = iconSections.map(({ groups }) =>
      groups.flatMap(({ icons }) => icons.map(({ kind }) => kind)),
    );
    const [binary, plain] = kinds;
    expect(binary.every((kind) => binaryLook(kind, true))).toBe(true);
    expect(plain.some((kind) => binaryLook(kind, true))).toBe(false);
    expect(new Set(kinds.flat()).size).toBe(kinds.flat().length);
    expect(binary.every((kind) => iconStateTexts(kind))).toBe(true);
  });
});

describe('選擇點位圖示帶入顯示文字', () => {
  it('依圖示帶入 0、1 的顯示文字', () => {
    expect(iconStateTexts('door')).toEqual(['關閉', '開啟']);
    expect(iconStateTexts('infrared')).toEqual(['正常', '偵測']);
    expect(iconStateTexts('fan')).toEqual(['停止', '運轉']);
    expect(iconStateTexts('normal')).toBeUndefined();
  });

  it('只覆蓋一般或上一個圖示帶入的文字，自訂文字不變', () => {
    expect(textsForIcon('door', undefined, '關', '開')).toEqual({
      offText: '關閉',
      onText: '開啟',
    });
    expect(textsForIcon('infrared', 'door', '關閉', '開啟')).toEqual({
      offText: '正常',
      onText: '偵測',
    });
    expect(textsForIcon('door', 'fan', '停機', '啟動中')).toEqual({});
    expect(textsForIcon('normal', 'door', '關閉', '開啟')).toEqual({});
  });
});
