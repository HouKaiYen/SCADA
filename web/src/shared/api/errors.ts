/** 欄位路徑（請求 JSON 的 camelCase 名稱與陣列索引，例如 pages[2].name；整體錯誤為空字串）對應訊息。 */
export type FieldErrors = Readonly<Record<string, readonly string[]>>;

/** 伺服器或連線錯誤的共同型別；message 可直接顯示。 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** 400：內容不符合規則。 */
export class ValidationError extends ApiError {
  constructor(
    readonly fieldErrors: FieldErrors = {},
    readonly details?: unknown,
  ) {
    super('內容不符合規則', 400);
  }
}

/** 409：版本或狀態衝突，code 例如 revisionConflict、inUse。 */
export class ConflictError extends ApiError {
  constructor(
    readonly code: string,
    message = '設定已被其他人更新',
    readonly users?: unknown,
    readonly equipment?: unknown,
    readonly layouts?: unknown,
  ) {
    super(message, 409);
  }
}

/** 401：登入已過期或被登出。 */
export class UnauthorizedError extends ApiError {
  constructor() {
    super('登入已過期，請重新登入', 401);
  }
}

/** 登入滿期限：畫面仍可查看，操作要先重新登入。 */
export class SessionExpiredError extends UnauthorizedError {
  constructor() {
    super();
    this.message = '登入已到期，請重新登入後再操作';
  }
}

/** 403：沒有權限，不重試。 */
export class ForbiddenError extends ApiError {
  constructor() {
    super('沒有權限執行此操作', 403);
  }
}

export class NotFoundError extends ApiError {
  constructor() {
    super('找不到資料', 404);
  }
}

/** 連不上伺服器（網路中斷、伺服器未啟動）；唯一會自動重試的錯誤。 */
export class NetworkError extends ApiError {
  constructor() {
    super('無法連線到伺服器', 0);
  }
}

export class ServerError extends ApiError {
  constructor(status: number, message = '伺服器發生錯誤，請稍後再試') {
    super(message, status);
  }
}

type Problem = {
  readonly errors?: unknown;
  readonly details?: unknown;
  readonly code?: unknown;
  readonly detail?: unknown;
  readonly users?: unknown;
  readonly equipment?: unknown;
  readonly layouts?: unknown;
};

const asProblem = (body: unknown): Problem =>
  typeof body === 'object' && body !== null ? (body as Problem) : {};

function toFieldErrors(value: unknown): FieldErrors {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return {};
  return Object.fromEntries(
    Object.entries(value).map(([path, messages]) => [
      path,
      Array.isArray(messages)
        ? messages.filter((item) => typeof item === 'string')
        : [],
    ]),
  );
}

/** 依狀態碼與 problem+json 內容轉成對應的錯誤。 */
export function toApiError(status: number, body: unknown): ApiError {
  const problem = asProblem(body);
  switch (status) {
    case 400:
      return new ValidationError(
        toFieldErrors(problem.errors),
        problem.details,
      );
    case 401:
      return problem.code === 'sessionExpired'
        ? new SessionExpiredError()
        : new UnauthorizedError();
    case 403:
      return new ForbiddenError();
    case 404:
      return new NotFoundError();
    case 409:
      return new ConflictError(
        typeof problem.code === 'string' ? problem.code : 'conflict',
        typeof problem.detail === 'string' ? problem.detail : undefined,
        problem.users,
        problem.equipment,
        problem.layouts,
      );
    case 503:
      // 伺服器說明目前不能使用的原因，例如影像轉發尚未啟用
      return new ServerError(
        status,
        typeof problem.detail === 'string' ? problem.detail : undefined,
      );
    default:
      return new ServerError(status);
  }
}

/** 某欄位的錯誤訊息，供欄位旁顯示；不是驗證錯誤時為空陣列。 */
export function messagesAt(error: unknown, path: string): readonly string[] {
  return error instanceof ValidationError
    ? (error.fieldErrors[path] ?? [])
    : [];
}

/** 全部問題，依伺服器回傳順序；沒有任何欄位錯誤時以錯誤本身的訊息列在頂端。 */
export function allMessages(
  error: unknown,
): readonly { readonly path: string; readonly message: string }[] {
  if (!(error instanceof Error)) return [];
  const fields =
    error instanceof ValidationError
      ? Object.entries(error.fieldErrors).flatMap(([path, messages]) =>
          messages.map((message) => ({ path, message })),
        )
      : [];
  return fields.length > 0 ? fields : [{ path: '', message: error.message }];
}

/** 查詢重試規則：只重試連線錯誤，最多三次；400、403、409 等不重試。 */
export function retryOnNetworkError(failureCount: number, error: unknown) {
  return error instanceof NetworkError && failureCount < 3;
}
