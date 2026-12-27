import { describe, expect, it } from 'vitest';
import {
  addressRef,
  type Area,
  type BacnetDevice,
  type Address,
} from './address';
import {
  generateObjects,
  parseObjectImport,
  validateBacnetDevice,
} from './bacnet';
import { parseObject } from './bacnet-objects';

const object = <T extends Area>(
  area: T,
  offset: number,
): Address & { area: T } => ({
  id: `${area}-${offset}`,
  moduleId: 'ch-01',
  area,
  offset,
  note: '',
});

describe('BACnet 物件寫法', () => {
  it.each([
    ['AI-3', 'analogInput', 3],
    ['ai3', 'analogInput', 3],
    ['AV:12', 'analogValue', 12],
    ['BO 0', 'binaryOutput', 0],
    ['analog-input 3', 'analogInput', 3],
    ['Multi-State Value_2', 'multiStateValue', 2],
    ['MV-1', 'multiStateValue', 1],
    ['MSI-4194302', 'multiStateInput', 4194302],
  ])('%s', (text, area, offset) => {
    expect(parseObject(text)).toEqual({ area, offset });
  });

  it.each(['XX-1', 'AI', '3', '', 'AI-4194303', '40001'])(
    '拒絕「%s」',
    (text) => {
      expect(parseObject(text)).toBeUndefined();
    },
  );

  it('以「類型-編號」顯示', () => {
    expect(addressRef(object('analogInput', 3))).toBe('AI-3');
    expect(addressRef(object('multiStateValue', 1))).toBe('MSV-1');
  });
});

describe('加入物件', () => {
  it('依類型與編號範圍產生', () => {
    const result = generateObjects('m', 'binaryInput', '1', '16', '備註');
    expect(result.ok && result.addresses.map(addressRef)).toEqual(
      Array.from({ length: 16 }, (_, index) => `BI-${index + 1}`),
    );
    expect(result.ok && result.addresses[0].note).toBe('');
  });

  it('單一物件保留備註', () => {
    const result = generateObjects('m', 'analogInput', '0', '', ' 溫度 ');
    expect(result.ok && result.addresses).toEqual([
      { moduleId: 'm', area: 'analogInput', offset: 0, note: '溫度' },
    ]);
  });

  it.each([
    ['', ''],
    ['a', ''],
    ['1', '4194303'],
    ['5', '1'],
    ['1', '501'],
  ])('拒絕範圍 %s 到 %s', (from, to) => {
    expect(generateObjects('m', 'analogInput', from, to, '').ok).toBe(false);
  });

  it('匯入點表：略過標題並回報錯誤列', () => {
    const result = parseObjectImport(
      'm',
      '物件,備註\nAI:1,出水溫度\nanalog-value 2\t溫度設定\nXX-1',
    );
    expect(
      result.addresses.map((item) => [addressRef(item), item.note]),
    ).toEqual([
      ['AI-1', '出水溫度'],
      ['AV-2', '溫度設定'],
    ]);
    expect(result.errors).toEqual([{ line: 4, message: '物件「XX-1」不正確' }]);
  });

  it('第一列是寫錯的物件時仍回報，不當成標題', () => {
    expect(parseObjectImport('m', 'XX-1,溫度\nAI-1').errors).toHaveLength(1);
  });
});

describe('BACnet 設備驗證', () => {
  const facp: BacnetDevice = {
    id: 'facp',
    protocol: 'bacnetIp',
    name: 'FACP-01',
    host: '192.168.20.31',
    port: 47808,
    online: true,
  };
  const draft = {
    name: 'CH-02',
    host: '192.168.20.12',
    port: '47808',
    roundPauseMs: '100',
  };

  it('每輪間隔須為 0–60000 毫秒的整數', () => {
    expect(
      validateBacnetDevice({ ...draft, roundPauseMs: '70000' }, [])
        .roundPauseMs,
    ).toBe('每輪間隔須為 0–60000 毫秒的整數');
    expect(validateBacnetDevice({ ...draft, roundPauseMs: '0' }, [])).toEqual(
      {},
    );
  });

  it('合法設定沒有錯誤', () => {
    expect(validateBacnetDevice(draft, [facp])).toEqual({});
  });

  it('名稱、IP 與連接埠', () => {
    expect(
      Object.keys(
        validateBacnetDevice(
          { ...draft, name: ' ', host: '192.168.20.256', port: '0' },
          [facp],
        ),
      ),
    ).toEqual(['name', 'host', 'port']);
    expect(
      validateBacnetDevice({ ...draft, host: 'chiller.local' }, []).host,
    ).toBeDefined();
  });

  it('IP 與連接埠的組合不可重複，編輯自己時除外', () => {
    const same = { ...draft, host: facp.host };
    expect(validateBacnetDevice(same, [facp]).host).toContain('FACP-01');
    expect(validateBacnetDevice({ ...same, port: '47809' }, [facp])).toEqual(
      {},
    );
    expect(validateBacnetDevice(same, [facp], facp.id)).toEqual({});
  });
});
