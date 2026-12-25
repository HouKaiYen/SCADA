import { api, send } from '@/shared/api';

export type PublicNetwork = {
  readonly network: string;
  readonly excluded: boolean;
  readonly description: string;
};

/** 免登入查看設定：開放的子系統與內部網段；有自己的修訂版本。 */
export type PublicView = {
  readonly revision: number;
  readonly subsystems: string[];
  readonly networks: PublicNetwork[];
  /** 經對外入口連入者是否也可免登入查看 */
  readonly externalEntry: boolean;
};

export async function loadPublicView() {
  return (await send(
    api.GET('/api/site/public-view'),
  )) as unknown as PublicView;
}

export async function savePublicView(value: PublicView) {
  return (await send(
    api.PUT('/api/site/public-view', { body: value }),
  )) as unknown as PublicView;
}
