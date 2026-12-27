import { describe, expect, it } from 'vitest';
import { type CommunicationModule } from './address';
import { moduleDraft, moduleValues, validateModule } from './module-form';

const modules = [
  { id: 'm1', name: 'DI 模組', unitId: 1 },
] as unknown as CommunicationModule[];

describe('通訊模組表單', () => {
  it('新增時 Unit ID 接在現有模組之後', () => {
    expect(moduleDraft(undefined, modules, 'rtu').unitId).toBe('2');
    expect(moduleDraft(undefined, [], 'tcp').unitId).toBe('0');
  });

  it('檢查名稱、Unit ID 重複與一次讀取數量', () => {
    const draft = {
      name: ' ',
      unitId: '1',
      registerBlock: '126',
      coilBlock: '',
    };
    expect(validateModule(draft, modules, 'rtu')).toEqual({
      name: '模組名稱不可空白',
      unitId: 'Unit ID 1 已被「DI 模組」使用',
      registerBlock: '一次讀取暫存器數須為 1–125',
    });
  });

  it('讀取數量留空時不指定', () => {
    expect(
      moduleValues({
        name: ' A ',
        unitId: '3',
        registerBlock: '',
        coilBlock: '8',
      }),
    ).toEqual({
      name: 'A',
      unitId: 3,
      registerBlock: undefined,
      coilBlock: 8,
    });
  });
});
