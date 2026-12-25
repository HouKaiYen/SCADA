import { api, send } from '@/shared/api';
import type { VideoSource } from '../model/cameras';
import { sourceInput } from './cameras';

export type Preview = { readonly id: string; readonly playlistPath: string };

/** 以目前輸入的來源建立短效預覽；不改變已儲存的設定。 */
export async function openPreview(source: VideoSource): Promise<Preview> {
  const body: unknown = await send(
    api.POST('/api/camera-previews', {
      body: { source: sourceInput(source), cameraId: source.id },
    }),
  );
  return body as Preview;
}

/** 關閉預覽；失敗時伺服器會在逾時後自動移除。 */
export const closePreview = ({ id }: Preview) =>
  send(
    api.DELETE('/api/camera-previews/{id}', { params: { path: { id } } }),
  ).catch(() => undefined);
