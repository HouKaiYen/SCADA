import createClient from 'openapi-fetch';
import {
  ApiError,
  ConflictError,
  NetworkError,
  SessionExpiredError,
  toApiError,
} from './errors';
import type { paths } from './schema';

type Place = Pick<Location, 'pathname' | 'search' | 'hash'>;

/** 登入頁網址，登入後返回原本的網址。 */
export function loginUrl(place: Place) {
  if (place.pathname === '/change-password') {
    // 這一頁只是登入流程的中途，記下的是登入後原本要去的頁面
    const target = new URLSearchParams(place.search).get('redirect');
    return target ? '/login?redirect=' + encodeURIComponent(target) : '/login';
  }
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

let expired: (operation: boolean) => void = () => {};

/**
 * 設定登入到期（401 sessionExpired）時的處理，回傳取消函式。
 * operation 表示被拒絕的是會改變資料的操作（而不是讀取）；操作不會自動重送。
 */
export function onSessionExpired(handler: (operation: boolean) => void) {
  expired = handler;
  return () => {
    if (expired === handler) expired = () => {};
  };
}

/** 畫面已知登入到期時，不送出操作，直接走與操作被拒絕相同的重新登入流程。 */
export const requireSignIn = () => expired(true);

const lockRejections = new Set<() => void>();

/** 寫入被他人的編輯登記擋下（409 lockedByOther）時通知，讓持有登記的畫面立即重新確認；回傳取消函式。 */
export function onLockRejected(handler: () => void) {
  lockRejections.add(handler);
  return () => {
    lockRejections.delete(handler);
  };
}

/** 寫入請求的回應，用來分辨被拒絕的是操作還是讀取。 */
const writes = new WeakSet<Response>();

/**
 * 這個瀏覽器分頁的代號（每次開啟分頁重新產生）：隨每個請求送出，伺服器用它分辨同一帳號的不同分頁，
 * 作為設備編輯登記的持有者。用亂數填位元組而非 randomUUID，因為非 https 的內網網址沒有後者。
 */
export const clientId = Array.from(
  crypto.getRandomValues(new Uint8Array(16)),
  (byte) => byte.toString(16).padStart(2, '0'),
).join('');

/**
 * 依後端 OpenAPI 文件產生型別的客戶端；同源並帶登入 Cookie。
 * 每次送出時才取用 globalThis.fetch（openapi-fetch 預設在建立時就固定），讓測試的模擬伺服器能攔截。
 */
export function createApiClient(
  // 瀏覽器中等同相對網址；測試環境（jsdom）的 Request 需要完整網址
  baseUrl = typeof location === 'undefined' ? '' : location.origin,
) {
  return createClient<paths>({
    baseUrl,
    credentials: 'same-origin',
    fetch: async (request) => {
      request.headers.set('X-Client-Id', clientId);
      const response = await globalThis.fetch(request);
      if (request.method !== 'GET' && request.method !== 'HEAD')
        writes.add(response);
      return response;
    },
  });
}

export const api = createApiClient();

type Outcome<T> = {
  readonly data?: T;
  readonly error?: unknown;
  readonly response: Response;
};

/**
 * 送出請求：成功回傳內容，失敗依狀態碼丟出對應的錯誤。
 * 401 預設先交給登入處理（導向登入頁）；登入與身分查詢以 redirectOnUnauthorized: false 自行處理。
 */
export async function send<T>(
  request: Promise<Outcome<T>>,
  { redirectOnUnauthorized = true }: { redirectOnUnauthorized?: boolean } = {},
): Promise<T> {
  let outcome: Outcome<T>;
  try {
    outcome = await request;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new NetworkError();
  }

  const { data, error, response } = outcome;
  if (!response.ok) {
    const failure = toApiError(response.status, error);
    if (response.status === 401 && redirectOnUnauthorized) {
      // 登入到期不清掉畫面：由畫面決定提示重新登入。
      if (failure instanceof SessionExpiredError) expired(writes.has(response));
      else unauthorized();
    }
    if (failure instanceof ConflictError && failure.code === 'lockedByOther')
      lockRejections.forEach((handler) => handler());
    throw failure;
  }
  return data as T;
}
