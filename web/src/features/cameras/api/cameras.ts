import { queryOptions } from '@tanstack/react-query';
import { api, NotFoundError, send } from '@/shared/api';
import { codeOf, type Camera, type VideoSource } from '../model/cameras';
import { cleanSource } from '../model/stream-source';
import { saveEach, type SaveResult } from './save-each';

/** 伺服器回傳的來源；非工程人員為 null。 */
export type SavedSource = {
  readonly url: string | null;
  readonly username: string | null;
  readonly hasPassword: boolean;
} | null;

type SavedCamera = Pick<
  Camera,
  | 'id'
  | 'revision'
  | 'number'
  | 'name'
  | 'x'
  | 'y'
  | 'bearing'
  | 'fieldOfView'
  | 'configured'
  | 'online'
> & { readonly source: SavedSource };

export const sourceFields = (source: SavedSource) => ({
  url: source?.url ?? '',
  username: source?.username ?? '',
  hasPassword: source?.hasPassword ?? false,
});

/** 送給伺服器的來源；沒有重新輸入密碼時為 null，伺服器沿用原本的。 */
export function sourceInput(source: VideoSource) {
  const { url, username, password } = cleanSource(source);
  return { url, username, password: password ?? null };
}

const toCamera = ({ source, ...camera }: SavedCamera): Camera => ({
  ...camera,
  code: codeOf(camera.number),
  ...sourceFields(source),
});

export const camerasQuery = (pageId: string) =>
  queryOptions({
    queryKey: ['cameras', pageId],
    queryFn: async () => {
      const body: unknown = await send(
        api.GET('/api/cameras', { params: { query: { pageId } } }),
      );
      return (body as SavedCamera[]).map(toCamera);
    },
  });

async function putCamera(pageId: string, camera: Camera) {
  const { revision, name, x, y, bearing, fieldOfView } = camera;
  const body: unknown = await send(
    api.PUT('/api/cameras/{id}', {
      params: { path: { id: camera.id } },
      body: {
        revision,
        pageId,
        name,
        x,
        y,
        bearing,
        fieldOfView,
        source: sourceInput(camera),
      },
    }),
  );
  return toCamera(body as SavedCamera);
}

async function removeCamera({ id, revision }: Camera) {
  try {
    await send(
      api.DELETE('/api/cameras/{id}', {
        params: { path: { id }, query: { revision } },
      }),
    );
  } catch (error) {
    // 別人已經刪除，結果相同
    if (!(error instanceof NotFoundError)) throw error;
  }
}

/** 儲存一個頁面的攝影機：base 為開始編輯時的內容，只送出有變更的。 */
export const saveCameras = (
  pageId: string,
  base: readonly Camera[],
  cameras: readonly Camera[],
): Promise<SaveResult<Camera>> =>
  saveEach(base, cameras, {
    put: (camera) => putCamera(pageId, camera),
    remove: removeCamera,
  });
