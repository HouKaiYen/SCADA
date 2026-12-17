/** 系統入口登記的產品；日後新增產品只需登記一項並加上路由。 */
export type Product = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** 進入產品的網址（未登入時先到登入頁） */
  readonly path: string;
  readonly enabled: boolean;
};

export const products: readonly Product[] = [
  {
    id: 'scada',
    name: 'SCADA',
    description: '案場監控與工程管理',
    path: '/monitoring',
    enabled: true,
  },
];

/** 首頁：只有一項啟用的產品時直接進入，兩項以上顯示入口清單。 */
export function entryTarget(
  list: readonly Product[],
):
  | { readonly kind: 'redirect'; readonly path: string }
  | { readonly kind: 'list'; readonly products: readonly Product[] } {
  const enabled = list.filter((product) => product.enabled);
  return enabled.length === 1
    ? { kind: 'redirect', path: enabled[0].path }
    : { kind: 'list', products: enabled };
}
