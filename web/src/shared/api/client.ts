import createClient from 'openapi-fetch';
import { ApiError, NetworkError, toApiError } from './errors';
import type { paths } from './schema';

type Place = Pick<Location, 'pathname' | 'search' | 'hash'>;

/** 登入頁網址，登入後返回原本的網址。 */
export function loginUrl(place: Place) {
  return (
    '/login?redirect=' +
    encodeURIComponent(place.pathname + place.search + place.hash)
  );
}

let unauthorized = () => window.location.assign(loginUrl(window.location));

/** 設定工作階段過期（401）時的處理，預設導向登入頁；由應用程式在登入流程完成後替換。 */
export function onUnauthorized(handler: () => void) {
  unauthorized = handler;
}

/**
 * 依後端 OpenAPI 文件產生型別的客戶端；同源並帶登入 Cookie。
 * 每次送出時才取用 globalThis.fetch（openapi-fetch 預設在建立時就固定），讓測試的模擬伺服器能攔截。
 */
export function createApiClient(baseUrl = '') {
  return createClient<paths>({
    baseUrl,
    credentials: 'same-origin',
    fetch: (request) => globalThis.fetch(request),
  });
}

export const api = createApiClient();

type Outcome<T> = {
  readonly data?: T;
  readonly error?: unknown;
  readonly response: Response;
};

/** 送出請求：成功回傳內容，失敗依狀態碼丟出對應的錯誤；401 先交給登入處理。 */
export async function send<T>(request: Promise<Outcome<T>>): Promise<T> {
  let outcome: Outcome<T>;
  try {
    outcome = await request;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new NetworkError();
  }

  const { data, error, response } = outcome;
  if (!response.ok) {
    if (response.status === 401) unauthorized();
    throw toApiError(response.status, error);
  }
  return data as T;
}
