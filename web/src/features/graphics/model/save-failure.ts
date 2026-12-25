import { ConflictError, ForbiddenError } from '@/shared/api';

/** 儲存圖控失敗的說明；版面引用的項目已刪除時沿用伺服器訊息，被他人更新時要先重新讀取。 */
export function saveFailure(error: unknown) {
  if (error instanceof ConflictError)
    return error.code === 'missingReference' || error.code === 'lockedByOther'
      ? error.message
      : '這個頁面已被其他人更新，請重新讀取後再修改。';
  if (error instanceof ForbiddenError) return '沒有儲存圖控的權限。';
  return '儲存失敗，請稍後再試。';
}
