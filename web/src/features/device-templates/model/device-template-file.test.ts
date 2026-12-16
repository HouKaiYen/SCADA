import { describe, expect, it } from 'vitest';
import type { DeviceTemplate } from './device-template';
import {
  parseTemplateFile,
  templateFileName,
  toTemplateFile,
} from './device-template-file';

const meter: DeviceTemplate = {
  id: 'pm-8',
  name: '八迴路電表 PM-8',
  protocol: 'modbus',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 8,
  loopStride: 100,
  registerBlock: 64,
  coilBlock: 512,
  points: [
    {
      name: '電壓',
      area: 'holdingRegister',
      offset: 0,
      format: 'float32',
      decimals: 1,
      unit: 'V',
      meterItem: 'voltage',
    },
  ],
};

describe('範本檔', () => {
  it('匯出後再匯入得到相同設定，不含案場的 id', () => {
    const text = toTemplateFile(meter);
    const parsed = JSON.parse(text) as Record<string, unknown>;
    expect(parsed).toMatchObject({
      format: 'scada-device-template',
      version: 1,
      name: '八迴路電表 PM-8',
    });
    expect(parsed).not.toHaveProperty('id');
    const result = parseTemplateFile(text, () => 'new-id');
    expect(result).toEqual({ ok: true, template: { ...meter, id: 'new-id' } });
  });

  it('檔名去除不可用字元', () => {
    expect(templateFileName({ ...meter, name: 'A/B:C*電表' })).toBe(
      'A_B_C_電表.json',
    );
  });

  it('不是範本檔或格式錯誤時列出原因', () => {
    expect(parseTemplateFile('{', () => 'x')).toEqual({
      ok: false,
      problems: ['不是 JSON 檔'],
    });
    expect(parseTemplateFile('{"name":"x"}', () => 'x')).toEqual({
      ok: false,
      problems: ['不是型號範本檔'],
    });
    expect(
      parseTemplateFile(
        JSON.stringify({ format: 'scada-device-template', version: 9 }),
        () => 'x',
      ),
    ).toEqual({ ok: false, problems: ['範本檔版本 9 不支援，請更新系統'] });
  });

  it('欄位錯誤與範本問題一次列出', () => {
    const text = JSON.stringify({
      format: 'scada-device-template',
      version: 1,
      name: '',
      protocol: 'modbus',
      subsystemId: 'energy',
      loops: 2,
      loopStride: 100,
      registerBlock: 300,
      coilBlock: 512,
      points: [{ name: '電壓', area: 'xx', offset: 0, unit: 'V' }],
    });
    expect(parseTemplateFile(text, () => 'x')).toEqual({
      ok: false,
      problems: [
        '第 1 點區段「xx」不正確',
        '型號名稱不可空白',
        '暫存器區塊須為 1–125',
      ],
    });
  });
});
