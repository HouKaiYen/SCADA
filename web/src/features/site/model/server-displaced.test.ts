import { describe, expect, it } from 'vitest';
import { ConflictError, toApiError } from '@/shared/api';
import { serverDisplaced } from './server-displaced';

const item = {
  id: 'e1',
  name: '空調箱 AHU-01',
  subsystemId: 'hvac',
  subsystemName: '空調',
  pageId: 'b1',
  pageName: 'B1',
  reason: 'floor',
};

describe('serverDisplaced', () => {
  it('伺服器以仍有設備拒絕儲存時列出設備、位置與原因', () => {
    const error = toApiError(409, {
      code: 'inUse',
      equipment: [
        item,
        {
          ...item,
          id: 'e2',
          pageId: null,
          pageName: null,
          reason: 'subsystem',
        },
      ],
    });

    expect(serverDisplaced(error, (id) => `/equipment/${id}`)).toEqual([
      {
        equipment: {
          id: 'e1',
          name: '空調箱 AHU-01',
          subsystemId: 'hvac',
          pageId: 'b1',
        },
        reason: 'floor',
        place: '空調／B1',
        href: '/equipment/e1',
      },
      {
        equipment: {
          id: 'e2',
          name: '空調箱 AHU-01',
          subsystemId: 'hvac',
          pageId: '',
        },
        reason: 'subsystem',
        place: '空調／未指定頁面',
        href: '/equipment/e2',
      },
    ]);
  });

  it('其他錯誤沒有設備清單', () => {
    expect(
      serverDisplaced(new ConflictError('revisionConflict'), String),
    ).toEqual([]);
    expect(serverDisplaced(new Error('x'), String)).toEqual([]);
  });
});
