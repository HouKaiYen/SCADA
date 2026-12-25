import { describe, expect, it } from 'vitest';
import { ConflictError, ForbiddenError, ServerError } from '@/shared/api';
import { saveFailure } from './save-failure';

describe('saveFailure', () => {
  it('版面引用的設備已被刪除時，提示設備已不存在', () => {
    const error = new ConflictError(
      'missingReference',
      '有設備或點位已不存在，請重新讀取圖控版面。',
    );
    expect(saveFailure(error)).toBe(
      '有設備或點位已不存在，請重新讀取圖控版面。',
    );
  });

  it('被他人更新、沒有權限與其他錯誤各有說明', () => {
    expect(saveFailure(new ConflictError('revisionConflict'))).toBe(
      '這個頁面已被其他人更新，請重新讀取後再修改。',
    );
    expect(saveFailure(new ForbiddenError())).toBe('沒有儲存圖控的權限。');
    expect(saveFailure(new ServerError(500))).toBe('儲存失敗，請稍後再試。');
  });
});

describe('saveFailure：他人持有編輯登記', () => {
  it('沿用伺服器訊息顯示編輯者', () => {
    const message = '「wang」正在編輯此圖控頁面，請等對方完成。';
    expect(saveFailure(new ConflictError('lockedByOther', message))).toBe(
      message,
    );
  });
});
