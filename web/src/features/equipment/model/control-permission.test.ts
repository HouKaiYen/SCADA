import { describe, expect, it } from 'vitest';
import { controlPermission } from './control-permission';
import type { Equipment, Point } from './equipment';

const equipment = { id: 'ahu', subsystemId: 'hvac' } as Equipment;
const point = (kind: string) => ({ id: kind, decode: { kind } }) as Point;
const granted = (...actions: string[]) =>
  controlPermission({
    fullAccess: false,
    subsystems: [{ id: 'hvac', actions: ['view', ...actions] }],
    devices: [],
  });

describe('設備卡片的控制權限', () => {
  it('只有查看權時，開關、設定值與警報開關都不可操作', () => {
    const allowed = granted();
    expect(allowed.point(equipment, point('bit'))).toBe(false);
    expect(allowed.point(equipment, point('number'))).toBe(false);
    expect(allowed.arming(equipment)).toBe(false);
  });

  it('啟動或停止任一權限可操作開關，設定值另需調整設定值', () => {
    for (const action of ['controlStart', 'controlStop']) {
      expect(granted(action).point(equipment, point('bit'))).toBe(true);
      expect(granted(action).point(equipment, point('registerBit'))).toBe(true);
      expect(granted(action).point(equipment, point('codeMap'))).toBe(false);
    }
    expect(granted('controlSetpoint').point(equipment, point('codeMap'))).toBe(
      true,
    );
    expect(granted('controlSetpoint').point(equipment, point('bit'))).toBe(
      false,
    );
  });

  it('警報開關須同時具備啟動與停止權限', () => {
    expect(granted('controlStart').arming(equipment)).toBe(false);
    expect(granted('controlStart', 'controlStop').arming(equipment)).toBe(true);
  });

  it('設備有例外時只依例外；授權尚未載入時不可操作', () => {
    const exception = controlPermission({
      fullAccess: false,
      subsystems: [{ id: 'hvac', actions: ['controlStart'] }],
      devices: [{ equipmentId: 'ahu', actions: ['view'] }],
    });
    expect(exception.point(equipment, point('bit'))).toBe(false);
    expect(controlPermission(undefined).point(equipment, point('bit'))).toBe(
      false,
    );
  });
});
