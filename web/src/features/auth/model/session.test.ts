import { describe, expect, it } from 'vitest';
import {
  canViewReliability,
  canViewSubsystem,
  currentActor,
  roleLabel,
  setCurrentActor,
  type Session,
} from './session';

describe('操作者與角色名稱', () => {
  it('依登入的帳號與角色標示操作者，登出後註明未登入', () => {
    setCurrentActor({
      username: 'op1',
      roleId: 'operator',
      roleLabel: roleLabel('operator'),
      canControl: true,
      canEngineer: false,
      manageRoles: false,
      viewableSubsystems: [],
      viewOnly: false,
      expiresInSeconds: 0,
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

describe('可查看的子系統', () => {
  const session = (viewableSubsystems: string[] | null): Session => ({
    username: 'u',
    roleId: 'night',
    roleLabel: 'night',
    canControl: false,
    canEngineer: false,
    manageRoles: false,
    viewableSubsystems,
    viewOnly: false,
    expiresInSeconds: 0,
    passwordChangeRecommended: false,
  });

  it('只可查看授權的子系統；不受限者全可；未登入全不可', () => {
    expect(canViewSubsystem(session(['lighting']), 'lighting')).toBe(true);
    expect(canViewSubsystem(session(['lighting']), 'hvac')).toBe(false);
    expect(canViewSubsystem(session(null), 'hvac')).toBe(true);
    expect(canViewSubsystem(null, 'lighting')).toBe(false);
  });

  it('可靠度分析僅限不受限的身分', () => {
    expect(canViewReliability(session(null))).toBe(true);
    expect(canViewReliability(session(['lighting']))).toBe(false);
    expect(canViewReliability(undefined)).toBe(false);
  });
});
