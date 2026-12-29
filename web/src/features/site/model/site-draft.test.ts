import { describe, expect, it } from 'vitest';
import { ConflictError } from '@/shared/api';
import { saveRefusal, subsystemErrors } from './site-draft';

const href = (id: string) => `/equipment/${id}`;

describe('subsystemErrors', () => {
  it('只有啟用且分頁的子系統需要頁面', () => {
    const errors = subsystemErrors({
      enabled: { fire: true, energy: true, access: false },
      subsystemPages: {},
    });
    expect(errors).toEqual({ fire: '已啟用的子系統至少需配置一個頁面' });
  });
});

describe('saveRefusal', () => {
  it('分辨版面確認、衝突與其他失敗', () => {
    const layouts = new ConflictError('layouts', '', undefined, undefined, [
      { subsystemName: '消防', pageName: 'B1' },
    ]);
    expect(saveRefusal(layouts, href)).toEqual({
      kind: 'layouts',
      places: ['消防／B1'],
    });
    expect(saveRefusal(new ConflictError('revision'), href).kind).toBe(
      'conflict',
    );
    expect(saveRefusal(new Error('x'), href).kind).toBe('rejected');
  });
});
