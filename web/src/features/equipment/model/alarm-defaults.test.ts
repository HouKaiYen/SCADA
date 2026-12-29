import { describe, expect, it } from 'vitest';
import {
  alarmStateTexts,
  applyAlarmDefaults,
  defaultAlarmText,
  stateAlarmTexts,
  refreshAlarmTexts,
  placesIn,
} from './alarm-defaults';
import { defaultNumber, emptyAlarm } from './point-draft';
import { type Equipment, type Point } from './equipment';

const place = (equipmentId: string) =>
  equipmentId === 'fire-1'
    ? { floor: 'B1', subsystemId: 'fire', equipmentName: '消防受信總機' }
    : { floor: '3F', subsystemId: 'hvac', equipmentName: '空調箱 AHU-01' };
const ahu = place('ahu');

const point = (values: Partial<Point> = {}): Point => ({
  id: 'p1',
  addressId: 'a1',
  equipmentId: 'ahu',
  pointName: '故障',
  writable: false,
  decode: { kind: 'bit' },
  offText: '關',
  onText: '開',
  unit: '',
  alarm: emptyAlarm,
  ...values,
});

describe('警報狀態文字預設', () => {
  it('點位名稱含警報關鍵字時以該字為觸發文字', () => {
    expect(alarmStateTexts('漏水偵測', 'water')).toEqual(['正常', '漏水']);
  });
  it('否則依設備所屬子系統', () => {
    expect(alarmStateTexts('偵煙器 A', 'fire')).toEqual(['正常', '火警']);
  });
  it('都沒有對應時為未觸發／觸發', () => {
    expect(alarmStateTexts('DI-3', 'lighting')).toEqual(['未觸發', '觸發']);
  });
});

describe('警報文字預設：等級-頁面-設備名稱-狀態', () => {
  it('數位點位用觸發狀態的文字', () => {
    expect(
      defaultAlarmText(
        point({ onText: '故障', alarm: { ...emptyAlarm, condition: 'on' } }),
        ahu,
      ),
    ).toBe('一般-3F-空調箱 AHU-01-故障');
  });
  it('數值點位用門檻', () => {
    expect(
      defaultAlarmText(
        point({
          pointName: '回風溫度',
          decode: defaultNumber,
          unit: '℃',
          alarm: { ...emptyAlarm, condition: 'high', threshold: '30' },
        }),
        ahu,
      ),
    ).toBe('一般-3F-空調箱 AHU-01-高於30℃');
  });
  it('沒有頁面的設備（能源管理）略過頁面', () => {
    expect(
      defaultAlarmText(
        point({
          pointName: '功率',
          decode: defaultNumber,
          unit: 'kW',
          alarm: { ...emptyAlarm, condition: 'high', threshold: '80' },
        }),
        { floor: '', equipmentName: 'B1 配電盤-L1' },
      ),
    ).toBe('一般-B1 配電盤-L1-高於80kW');
  });
});

describe('套用警報預設', () => {
  it('開啟警報時把一般的開／關改為依設備的狀態文字並產生警報文字', () => {
    const prev = point({ equipmentId: 'fire-1', pointName: '偵煙器 A' });
    const next = applyAlarmDefaults(
      prev,
      { ...prev, alarm: { ...prev.alarm, enabled: true } },
      place,
    );
    expect([next.offText, next.onText]).toEqual(['正常', '火警']);
    expect(next.alarm.text).toBe('一般-B1-消防受信總機-火警');
  });

  it('不覆蓋自訂的狀態文字', () => {
    const prev = point({ pointName: '運轉', offText: '停止', onText: '運轉' });
    const next = applyAlarmDefaults(
      prev,
      { ...prev, alarm: { ...prev.alarm, enabled: true, condition: 'off' } },
      place,
    );
    expect([next.offText, next.onText]).toEqual(['停止', '運轉']);
    expect(next.alarm.text).toBe('一般-3F-空調箱 AHU-01-停止');
  });

  it('警報文字仍為預設時隨條件、等級、所屬設備更新', () => {
    const prev = applyAlarmDefaults(
      point(),
      point({ alarm: { ...emptyAlarm, enabled: true } }),
      place,
    );
    expect(prev.alarm.text).toBe('一般-3F-空調箱 AHU-01-故障');
    const changed = applyAlarmDefaults(
      prev,
      { ...prev, alarm: { ...prev.alarm, condition: 'off' } },
      place,
    );
    expect(changed.alarm.text).toBe('一般-3F-空調箱 AHU-01-正常');
    const moved = applyAlarmDefaults(
      prev,
      { ...prev, equipmentId: 'fire-1' },
      place,
    );
    expect(moved.alarm.text).toBe('一般-B1-消防受信總機-故障');
    const raised = applyAlarmDefaults(
      prev,
      { ...prev, alarm: { ...prev.alarm, level: '重大' } },
      place,
    );
    expect(raised.alarm.text).toBe('重大-3F-空調箱 AHU-01-故障');
  });

  it('自訂的警報文字不被改動', () => {
    const prev = point({
      onText: '故障',
      alarm: { ...emptyAlarm, enabled: true, text: '空調箱跳脫' },
    });
    expect(
      applyAlarmDefaults(prev, { ...prev, pointName: '過載' }, place).alarm
        .text,
    ).toBe('空調箱跳脫');
  });
});

describe('設備改名或換頁面', () => {
  it('仍為預設的警報文字跟著更新，自訂的不變', () => {
    const before = ahu;
    const after = { ...ahu, floor: '5F', equipmentName: '空調箱 AHU-02' };
    const auto = point({
      onText: '故障',
      alarm: {
        ...emptyAlarm,
        enabled: true,
        text: '一般-3F-空調箱 AHU-01-故障',
      },
    });
    const custom = point({
      id: 'p2',
      onText: '故障',
      alarm: { ...emptyAlarm, enabled: true, text: '空調箱跳脫' },
    });
    const [a, b] = refreshAlarmTexts([auto, custom], before, after);
    expect(a.alarm.text).toBe('一般-5F-空調箱 AHU-02-故障');
    expect(b.alarm.text).toBe('空調箱跳脫');
  });
});

describe('stateAlarmTexts', () => {
  it('雙位元組合依各狀態的等級產生「等級-頁面-設備-狀態」', () => {
    const ats: Point = {
      id: 'ats',
      addressId: 'a',
      equipmentId: 'e',
      pointName: 'ATS 回授',
      writable: false,
      decode: {
        kind: 'bitCombo',
        otherAddressIds: ['b'],
        states: [
          { code: '10', text: '台電供電' },
          { code: '01', text: '發電機供電', level: '一般' },
          { code: '00', text: '無到位回授', level: '重大' },
          { code: '11', text: '兩側皆有回授', level: '重大' },
        ],
      },
      offText: '',
      onText: '',
      unit: '',
      alarm: { ...emptyAlarm, enabled: true, condition: 'code' },
    };
    expect(
      stateAlarmTexts(ats, { floor: 'B1', equipmentName: 'ATS-1' }).map(
        (item) => item.text,
      ),
    ).toEqual([
      '一般-B1-ATS-1-發電機供電',
      '重大-B1-ATS-1-無到位回授',
      '重大-B1-ATS-1-兩側皆有回授',
    ]);
  });
});

describe('警報開關預設', () => {
  const on = (values: Partial<Point>) => {
    const prev = point(values);
    return applyAlarmDefaults(
      prev,
      { ...prev, alarm: { ...prev.alarm, enabled: true } },
      place,
    ).alarm.armingSwitch;
  };

  it('紅外線與玻璃破碎開啟警報時預設提供警報開關', () => {
    expect(on({ icon: 'infrared' })).toBe(true);
    expect(on({ icon: 'glassBreak' })).toBe(true);
    expect(on({ icon: 'door' })).toBeUndefined();
  });

  it('工程人員取消過的不再自動勾選', () => {
    expect(
      on({ icon: 'infrared', alarm: { ...emptyAlarm, armingSwitch: false } }),
    ).toBe(false);
  });
});

describe('placesIn', () => {
  const equipment = [
    { id: 'p1', name: '泵浦', subsystemId: 'fire', pageId: 'b1' },
  ] as Equipment[];
  const at = placesIn(equipment, (pageId) => (pageId === 'b1' ? 'B1' : ''));

  it('取得設備的位置與名稱，找不到時各欄為空', () => {
    expect(at('p1')).toEqual({
      floor: 'B1',
      subsystemId: 'fire',
      equipmentName: '泵浦',
    });
    expect(at('none')).toEqual({
      floor: '',
      subsystemId: '',
      equipmentName: '',
    });
  });
});
