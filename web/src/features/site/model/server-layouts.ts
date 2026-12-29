import { ConflictError } from '@/shared/api';

type ServerLayout = {
  readonly subsystemName: string;
  readonly pageName: string;
};

/** 伺服器因儲存會刪除圖控版面而要求確認時，回傳受影響的「子系統／頁面」；其他錯誤回傳空清單。 */
export function serverLayouts(error: unknown): readonly string[] {
  if (!(error instanceof ConflictError) || !Array.isArray(error.layouts))
    return [];
  return (error.layouts as readonly ServerLayout[]).map(
    (item) => `${item.subsystemName}／${item.pageName}`,
  );
}
