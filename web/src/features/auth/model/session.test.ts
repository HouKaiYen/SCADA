import { describe, expect, it } from 'vitest';
import { currentActor, roleLabel, setCurrentActor } from './session';

describe('操作者與角色名稱', () => {
  it('依登入的帳號與角色標示操作者，登出後註明未登入', () => {
    setCurrentActor({
      username: 'op1',
      roleId: 'operator',
      roleLabel: roleLabel('operator'),
      canControl: true,
      canEngineer: false,
      manageRoles: false,
      passwordChangeRecommended: false,
    });
    expect(currentActor()).toBe('op1（操作員）');
    setCurrentActor(null);
    expect(currentActor()).toBe('未登入');
  });

  it('內建角色顯示中文，自訂角色顯示代號', () => {
    expect(roleLabel('engineer')).toBe('工程人員');
    expect(roleLabel('graphic-test')).toBe('graphic-test');
    expect(roleLabel(null)).toBe('未指派角色');
  });
});
