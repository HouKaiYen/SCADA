import { describe, expect, it } from 'vitest';
import { emptyAlarm } from '../model/point-draft';
import { type Alarm, type Decoding, type Point } from '../model/equipment';
import { fromPointBody, toPointBody } from './point-mapping';
import { lightingFromBody, lightingToBody } from './lighting-mapping';

const point = (decode: Decoding, extra: Partial<Point> = {}): Point => ({
  id: 'p1',
  addressId: 'a1',
  equipmentId: 'e1',
  pointName: '測試點位',
  writable: false,
  decode,
  offText: '停止',
  onText: '運轉',
  unit: '',
  alarm: emptyAlarm,
  ...extra,
});

/** 轉成伺服器格式再轉回前端：內容不變。 */
const roundTrip = (value: Point) => {
  const body = toPointBody(value);
  expect(body).toBeDefined();
  return fromPointBody(JSON.parse(JSON.stringify(body)), 'e1');
};

describe('點位與伺服器格式互相轉換', () => {
  it('位元與暫存器位元，保留訊號反向', () => {
    for (const decode of [
      { kind: 'bit' },
      { kind: 'bit', invert: true },
      { kind: 'registerBit', bit: 3 },
      { kind: 'registerBit', bit: 5, invert: true },
    ] satisfies Decoding[])
      expect(roundTrip(point(decode)).decode).toEqual(decode);
    expect(toPointBody(point({ kind: 'bit', invert: true }))?.decode).toEqual({
      mode: 'direct',
      invert: true,
    });
  });

  it('數值：資料型別、字組順序、小數位與倍率來源、10 的次方、無效值', () => {
    const decode: Decoding = {
      kind: 'number',
      format: 'bcd32',
      lowWordFirst: true,
      swapBytes: true,
      decimals: 2,
      multiplier: 1,
      decimalsSource: 'a-places',
      multiplierSource: 'a-unit',
      multiplierPower: true,
      invalidValue: 4294967295,
    };
    expect(roundTrip(point(decode)).decode).toEqual(decode);
    const plain: Decoding = {
      kind: 'number',
      format: 'float32',
      lowWordFirst: false,
      swapBytes: false,
      decimals: 0,
      multiplier: 0.1,
    };
    expect(roundTrip(point(plain)).decode).toEqual(plain);
    expect(toPointBody(point(plain))?.decode).toMatchObject({
      mode: 'registers',
      format: 'float32',
      decimalPlaces: 0,
      multiplier: 0.1,
      decimalPlacesSourceId: null,
      multiplierIsPower: false,
      invalidRaw: null,
    });
  });

  it('代碼對照：代碼轉為數字、等級與圖示、開代碼與進位', () => {
    const decode: Decoding = {
      kind: 'codeMap',
      codeRadix: 16,
      codes: [
        { code: '0', text: '自動' },
        {
          code: '255',
          text: '手動',
          level: '重大',
          icon: 'fan',
          iconState: 'running',
          on: true,
        },
      ],
    };
    const body = toPointBody(point(decode));
    expect(body?.states).toEqual([
      {
        code: 0,
        text: '自動',
        level: null,
        icon: null,
        iconState: null,
        isOn: false,
      },
      {
        code: 255,
        text: '手動',
        level: 1,
        icon: 'fan',
        iconState: 'running',
        isOn: true,
      },
    ]);
    expect(body?.codeRadix).toBe(16);
    expect(roundTrip(point(decode)).decode).toEqual(decode);
  });

  it('位元欄位與雙位元組合', () => {
    const field: Decoding = {
      kind: 'bitField',
      startBit: 2,
      length: 3,
      codes: [{ code: '5', text: '運轉', level: '提示' }],
    };
    expect(toPointBody(point(field))?.decode).toEqual({
      mode: 'bitField',
      bit: 2,
      bitCount: 3,
    });
    expect(roundTrip(point(field)).decode).toEqual(field);

    const pair: Decoding = {
      kind: 'bitCombo',
      otherAddressIds: ['a2'],
      states: [
        { code: '10', text: '台電' },
        { code: '01', text: '發電機', level: '一般' },
        { code: '00', text: '無電', level: '重大' },
      ],
    };
    const body = toPointBody(point(pair));
    expect(body?.decode).toEqual({
      mode: 'bitCombo',
      additionalAddressIds: ['a2'],
    });
    expect(
      (body?.states as { code: number }[]).map((state) => state.code),
    ).toEqual([2, 1, 0]);
    expect(roundTrip(point(pair)).decode).toEqual(pair);

    const floors: Decoding = {
      kind: 'bitCombo',
      otherAddressIds: ['a2', 'a3', 'a4'],
      states: [
        { code: '1000', text: 'B1' },
        { code: '0010', text: '2F' },
      ],
    };
    const combo = toPointBody(point(floors));
    expect(combo?.decode).toEqual({
      mode: 'bitCombo',
      additionalAddressIds: ['a2', 'a3', 'a4'],
    });
    expect(
      (combo?.states as { code: number }[]).map((state) => state.code),
    ).toEqual([8, 2]);
    expect(roundTrip(point(floors)).decode).toEqual(floors);
  });

  it('多狀態點位的警報文字依各狀態產生，不沿用改解碼方式前留下的單一文字', () => {
    const body = toPointBody(
      point(
        {
          kind: 'codeMap',
          codes: [{ code: '1', text: '故障', level: '重大' }],
        },
        {
          alarm: {
            ...emptyAlarm,
            enabled: true,
            condition: 'code',
            text: '一般-B1-ATS-1-開',
          },
        },
      ),
    );
    expect(body?.alarm).toMatchObject({ condition: 'code', text: '' });
  });

  it('警報：條件名稱對應、門檻只用在高低、等級對應 1／3／5、關閉時不送', () => {
    const alarm = (value: Partial<Alarm>): Alarm => ({
      ...emptyAlarm,
      enabled: true,
      text: '警報',
      ...value,
    });
    const high = point(
      { kind: 'bit' },
      {
        alarm: alarm({
          condition: 'high',
          threshold: '28.5',
          level: '一般',
          armingSwitch: true,
        }),
      },
    );
    expect(toPointBody(high)?.alarm).toEqual({
      enabled: true,
      condition: 'above',
      threshold: 28.5,
      text: '警報',
      level: 3,
      armingSwitch: true,
    });
    expect(roundTrip(high).alarm).toEqual(high.alarm);
    const on = point(
      { kind: 'bit' },
      { alarm: alarm({ condition: 'on', level: '重大' }) },
    );
    expect(toPointBody(on)?.alarm).toMatchObject({
      condition: 'on',
      threshold: null,
      level: 1,
      armingSwitch: false,
    });
    expect(roundTrip(on).alarm).toEqual({ ...on.alarm, threshold: '' });
    expect(toPointBody(point({ kind: 'bit' }))?.alarm).toBeNull();
    expect(roundTrip(point({ kind: 'bit' })).alarm).toEqual(emptyAlarm);
  });

  it('控制、顯示與歷史儲存設定', () => {
    const full = point(
      { kind: 'bit' },
      {
        icon: 'fan',
        writable: true,
        pulse: true,
        feedbackPointId: 'p2',
        unit: '℃',
        history: { periodSec: 60, changeBy: 0.5 },
      },
    );
    expect(roundTrip(full)).toEqual(full);
    expect(roundTrip(point({ kind: 'bit' })).history).toBeUndefined();
  });

  it('BACnet 類比物件送出顯示小數位，讀回相同', () => {
    const analog = point({ kind: 'analog', decimals: 1 });
    expect(toPointBody(analog)).toMatchObject({
      decode: { mode: 'analog', decimalPlaces: 1 },
    });
    expect(roundTrip(analog)).toEqual(analog);
  });
});

describe('照明功能格', () => {
  it('沒有設定為 undefined，每格都空為空設定', () => {
    expect(lightingFromBody(null)).toBeUndefined();
    expect(lightingFromBody({ switchPointId: null, dimmer: null })).toEqual({});
  });

  it('無段調光往返：範圍原樣，沒綁位址的點位為空字串、送出時為 null', () => {
    const body = {
      switchPointId: 'sw',
      dimmer: { mode: 'stepless', pointId: null, min: 0, max: 100, steps: [] },
    };
    const lighting = lightingFromBody(body);
    expect(lighting).toEqual({
      switchPointId: 'sw',
      dimmer: { mode: 'stepless', pointId: '', min: 0, max: 100 },
    });
    expect(lightingToBody(lighting)).toEqual({
      switchPointId: 'sw',
      dimmer: { mode: 'stepless', pointId: null, min: 0, max: 100 },
      colorTemp: null,
    });
  });

  it('按鍵調光的檔位名稱與值互換欄位名稱', () => {
    const lighting = lightingFromBody({
      switchPointId: null,
      dimmer: {
        mode: 'steps',
        pointId: 'dim',
        steps: [
          { name: '關', value: 0 },
          { name: '亮', value: 100 },
        ],
      },
    });
    expect(lighting?.dimmer).toEqual({
      mode: 'steps',
      pointId: 'dim',
      steps: [
        { value: 0, text: '關' },
        { value: 100, text: '亮' },
      ],
    });
    expect(lightingToBody(lighting)).toEqual({
      switchPointId: null,
      dimmer: {
        mode: 'steps',
        pointId: 'dim',
        steps: [
          { name: '關', value: 0 },
          { name: '亮', value: 100 },
        ],
      },
      colorTemp: null,
    });
    expect(lightingToBody(undefined)).toBeNull();
  });
});
