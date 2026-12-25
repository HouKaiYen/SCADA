import {
  allMessages,
  ConflictError,
  NotFoundError,
  ValidationError,
} from './errors';

/** 寫入失敗的說明；修訂號衝突時由呼叫端重新讀取。 */
export function saveFailure(error: unknown) {
  if (
    error instanceof ConflictError &&
    ['nameTaken', 'inUse', 'lockedByOther'].includes(error.code)
  )
    return error.message;
  if (error instanceof ConflictError || error instanceof NotFoundError)
    return '其他人已修改或刪除，已重新讀取最新內容。';
  if (error instanceof ValidationError)
    return (
      allMessages(error)
        .map(({ message }) => message)
        .join('、') || '內容無效，請確認後再試。'
    );
  return error instanceof Error ? error.message : '儲存失敗，請稍後再試。';
}
