import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentActor } from './preview-roles';

describe('預覽的操作者', () => {
  afterEach(() => vi.unstubAllGlobals());

  const stubRole = (role: string | null) =>
    vi.stubGlobal('sessionStorage', { getItem: () => role });

  it('依登入的示範角色標示操作者，未登入時註明', () => {
    stubRole('engineer');
    expect(currentActor()).toBe('demo（工程人員）');
    stubRole(null);
    expect(currentActor()).toBe('demo（未登入）');
  });
});
