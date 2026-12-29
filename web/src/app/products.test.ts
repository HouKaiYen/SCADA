import { describe, expect, it } from 'vitest';
import { entryTarget, type Product } from './products';

const scada: Product = {
  id: 'scada',
  name: 'SCADA',
  description: '案場監控與工程管理',
  path: '/monitoring',
  enabled: true,
};

describe('系統入口', () => {
  it('只有一項產品時直接進入', () => {
    expect(entryTarget([scada])).toEqual({
      kind: 'redirect',
      path: '/monitoring',
    });
  });

  it('兩項以上時顯示清單，未啟用的不列', () => {
    const property: Product = {
      ...scada,
      id: 'property',
      name: '物業管理',
      path: '/property',
    };
    expect(entryTarget([scada, property])).toEqual({
      kind: 'list',
      products: [scada, property],
    });
    expect(entryTarget([scada, { ...property, enabled: false }])).toEqual({
      kind: 'redirect',
      path: '/monitoring',
    });
  });
});
