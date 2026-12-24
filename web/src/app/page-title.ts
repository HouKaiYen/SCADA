/** 路由的頁面標題；依網址參數決定者會查子系統是否啟用。 */
export type PageHandle = {
  readonly title:
    string | ((params: Readonly<Record<string, string | undefined>>) => string);
};

/** 路徑列的標題；子系統是否啟用要等案場設定載入才知道，載入前留空。 */
export function pageTitle(
  handle: PageHandle | undefined,
  params: Readonly<Record<string, string | undefined>>,
  siteLoaded: boolean,
): string {
  if (typeof handle?.title !== 'function') return handle?.title ?? '';
  return siteLoaded ? handle.title(params) : '';
}
