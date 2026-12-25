import { describe, expect, it } from 'vitest';
import {
  formatRef,
  generateProtocolRange,
  generateRange,
  mergeAddresses,
  parseImport,
  parseRef,
} from './address';

describe('參考位址', () => {
  it('依區段加首碼並自 1 起編號', () => {
    expect(formatRef('coil', 16)).toBe('00017');
    expect(formatRef('discreteInput', 0)).toBe('10001');
    expect(formatRef('inputRegister', 0)).toBe('30001');
    expect(formatRef('holdingRegister', 9999)).toBe('410000');
  });

  it('解析 5 或 6 碼參考位址', () => {
    expect(parseRef('00017')).toEqual({ area: 'coil', offset: 16 });
    expect(parseRef('40001')).toEqual({ area: 'holdingRegister', offset: 0 });
    expect(parseRef('410000')).toEqual({
      area: 'holdingRegister',
      offset: 9999,
    });
    for (const bad of ['20001', '40000', '4001', 'DI0', '465537'])
      expect(parseRef(bad)).toBeUndefined();
  });
});

describe('generateRange', () => {
  it('研華 DO 自 00017 起', () => {
    const result = generateRange('m', '00017', '00022', '');
    expect(result.ok && result.addresses.map((a) => a.offset)).toEqual([
      16, 17, 18, 19, 20, 21,
    ]);
  });

  it('起訖區段不同或順序相反時回傳錯誤', () => {
    expect(generateRange('m', '00001', '10001', '').ok).toBe(false);
    expect(generateRange('m', '40010', '40001', '').ok).toBe(false);
  });
});

describe('parseImport', () => {
  it('略過標題列，回報錯誤列', () => {
    const result = parseImport('m', '位址,備註\n40001\t電流\n00017,DO1\nDI0');
    expect(
      result.addresses.map((a) => `${a.area}${a.offset}${a.note}`),
    ).toEqual(['holdingRegister0電流', 'coil16DO1']);
    expect(result.errors).toEqual([{ line: 4, message: '位址「DI0」不正確' }]);
  });
});

describe('mergeAddresses', () => {
  it('略過重複位址', () => {
    let id = 0;
    const first = mergeAddresses(
      [],
      [{ moduleId: 'm', area: 'coil', offset: 0, note: '' }],
      () => `a${id++}`,
    );
    const second = mergeAddresses(
      first.addresses,
      [
        { moduleId: 'm', area: 'coil', offset: 0, note: '' },
        { moduleId: 'm', area: 'coil', offset: 1, note: '' },
      ],
      () => `a${id++}`,
    );
    expect(second).toMatchObject({ added: 1, skipped: 1 });
  });
});

describe('generateProtocolRange', () => {
  it('以協定位址（自 0 起）加區段產生位址，與參考位址差 1', () => {
    const result = generateProtocolRange('m', 'coil', '1', '4', '');
    expect(
      result.ok && result.addresses.map((a) => formatRef(a.area, a.offset)),
    ).toEqual(['00002', '00003', '00004', '00005']);
  });

  it('協定位址須為 0–65535 的整數', () => {
    expect(generateProtocolRange('m', 'holdingRegister', '-1', '', '').ok).toBe(
      false,
    );
    expect(
      generateProtocolRange('m', 'holdingRegister', '65536', '', '').ok,
    ).toBe(false);
    expect(
      generateProtocolRange('m', 'holdingRegister', 'abc', '', '').ok,
    ).toBe(false);
  });
});
