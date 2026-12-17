import { ValidationError } from '@/shared/api';

/** 伺服器欄位路徑（pages[2].name）所指的位置，以送出的清單順序為準。 */
type Draft = {
  readonly pages: readonly { readonly id: string; readonly name: string }[];
  /** 子系統 id，依送出的順序 */
  readonly order: readonly string[];
};

export type ServerFieldErrors = {
  /** 頁面 id → 錯誤訊息 */
  readonly pages: Readonly<Record<string, string>>;
  /** 子系統 id → 錯誤訊息 */
  readonly rows: Readonly<Record<string, string>>;
};

const pagePath = /^pages\[(\d+)\]\./;
const rowPath = /^subsystems\[(\d+)\]\./;

/** 把伺服器的驗證錯誤對應到頁面或子系統列；無法對應的留在頂端清單。 */
export function serverFieldErrors(
  error: unknown,
  draft: Draft,
): ServerFieldErrors {
  const pages: Record<string, string> = {};
  const rows: Record<string, string> = {};
  if (error instanceof ValidationError) {
    for (const [path, messages] of Object.entries(error.fieldErrors)) {
      const message = messages.join('；');
      const page = pagePath.exec(path);
      const row = rowPath.exec(path);
      const pageId = page ? draft.pages[Number(page[1])]?.id : undefined;
      const rowId = row ? draft.order[Number(row[1])] : undefined;
      if (pageId !== undefined) pages[pageId] ??= message;
      else if (rowId !== undefined) rows[rowId] ??= message;
    }
  }
  return { pages, rows };
}

/** 頂端錯誤清單中欄位路徑的說明文字，例如「頁面「3F」」。 */
export function describePath(
  path: string,
  draft: Draft,
  subsystemName: (id: string) => string,
) {
  const page = pagePath.exec(path);
  if (page) return `頁面「${draft.pages[Number(page[1])]?.name ?? ''}」`;
  const row = rowPath.exec(path);
  if (row)
    return `子系統「${subsystemName(draft.order[Number(row[1])] ?? '')}」`;
  return path;
}
