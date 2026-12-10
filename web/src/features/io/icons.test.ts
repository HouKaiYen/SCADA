import { describe, expect, it } from 'vitest';
import { iconStateTexts, stateIcon, textsForIcon } from './icons';

describe('依數位值切換的圖示', () => {
  it('門、窗、鐵捲門：0 顯示關閉、1 顯示開啟', () => {
    expect(stateIcon('door', false)).toBe('doorClosed');
    expect(stateIcon('door', true)).toBe('door');
    expect(stateIcon('window', false)).toBe('window');
    expect(stateIcon('window', true)).toBe('windowOpen');
    expect(stateIcon('shutter', false)).toBe('shutter');
    expect(stateIcon('shutter', true)).toBe('shutterOpen');
  });
  it('其他圖示不變；未知狀態維持原圖示', () => {
    expect(stateIcon('fan', true)).toBe('fan');
    expect(stateIcon('door', undefined)).toBe('door');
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
