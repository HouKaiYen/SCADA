import { describe, expect, it } from 'vitest';
import { ValidationError } from '@/shared/api';
import { describePath, serverFieldErrors } from './server-errors';

const draft = {
  pages: ['1F', '2F', '3F', '4F', '5F'].map((name) => ({
    id: `id-${name}`,
    name,
  })),
  order: ['parking', 'hvac', 'water'],
};

describe('serverFieldErrors', () => {
  it('頁面名稱重複時兩個頁面各自標示', () => {
    const error = new ValidationError({
      'pages[1].name': ['頁面名稱重複'],
      'pages[4].name': ['頁面名稱重複'],
    });
    expect(serverFieldErrors(error, draft)).toEqual({
      pages: { 'id-2F': '頁面名稱重複', 'id-5F': '頁面名稱重複' },
      rows: {},
    });
  });

  it('子系統列的錯誤依送出順序對應子系統', () => {
    const error = new ValidationError({
      'subsystems[2].pageIds': ['已啟用的子系統「給排水」至少要配置一個頁面'],
    });
    expect(serverFieldErrors(error, draft).rows).toEqual({
      water: '已啟用的子系統「給排水」至少要配置一個頁面',
    });
  });

  it('無法對應的錯誤與非驗證錯誤不標示欄位', () => {
    expect(
      serverFieldErrors(new ValidationError({ '': ['整體錯誤'] }), draft),
    ).toEqual({ pages: {}, rows: {} });
    expect(serverFieldErrors(new Error('x'), draft)).toEqual({
      pages: {},
      rows: {},
    });
  });
});

describe('describePath', () => {
  it('說明頁面與子系統，其他路徑原樣顯示', () => {
    const name = (id: string) => (id === 'hvac' ? '空調' : id);
    expect(describePath('pages[2].name', draft, name)).toBe('頁面「3F」');
    expect(describePath('subsystems[1].pageIds', draft, name)).toBe(
      '子系統「空調」',
    );
    expect(describePath('other', draft, name)).toBe('other');
  });
});
