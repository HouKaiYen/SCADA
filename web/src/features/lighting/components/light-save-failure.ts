import { ConflictError, ForbiddenError } from '@/shared/api';

/** 儲存失敗的說明；被他人更新時要重新整理頁面讀取最新內容。 */
export function saveFailure(error: unknown) {
  if (error instanceof ConflictError && error.code === 'lockedByOther')
    return error.message;
  if (error instanceof ConflictError)
    return '這個頁面已被其他人更新，請重新整理頁面讀取後再修改。';
  if (error instanceof ForbiddenError) return '沒有儲存圖控的權限。';
  return '儲存失敗，請稍後再試。';
}
