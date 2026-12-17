import { allMessages, ConflictError, messagesAt } from '@/shared/api';
import './data-feedback.css';

/** 讀取中：佔住原本內容的位置，避免版面跳動。 */
export function LoadingBlock({
  what,
  minHeight,
}: {
  what: string;
  minHeight?: number;
}) {
  return (
    <div
      className="data-feedback data-feedback--loading"
      role="status"
      aria-busy="true"
      style={{ minHeight }}
    >
      正在讀取{what}…
    </div>
  );
}

/** 讀取失敗：只影響這個區塊，顯示原因與重新讀取。 */
export function LoadError({
  what,
  error,
  onRetry,
}: {
  what: string;
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <div className="data-feedback data-feedback--error" role="alert">
      <strong>無法讀取{what}</strong>
      {error instanceof Error && <span>{error.message}</span>}
      <button type="button" onClick={onRetry}>
        重新讀取
      </button>
    </div>
  );
}

/** 儲存遇到版本衝突：保留畫面上的修改，由使用者決定重新讀取。 */
export function ConflictNotice({
  error,
  onReload,
}: {
  error: unknown;
  onReload: () => void;
}) {
  if (!(error instanceof ConflictError)) return null;
  return (
    <div className="data-feedback data-feedback--warning" role="alert">
      <strong>設定已被其他人更新</strong>
      <span>畫面上尚未儲存的修改仍保留；重新讀取會改為顯示最新內容。</span>
      <button type="button" onClick={onReload}>
        重新讀取
      </button>
    </div>
  );
}

/** 跳到標示 data-error-path 的欄位。 */
function jumpTo(path: string) {
  const field = document.querySelector<HTMLElement>(
    `[data-error-path="${CSS.escape(path)}"]`,
  );
  field?.scrollIntoView({ block: 'center' });
  field?.focus();
}

/**
 * 頂端錯誤清單：一次列出全部問題，有欄位的項目可點選跳到該欄位。
 * 欄位以 data-error-path 標示伺服器回傳的路徑（例如 pages[2].name）。
 */
export function FormErrors({
  error,
  labelOf = (path) => path,
}: {
  error: unknown;
  labelOf?: (path: string) => string;
}) {
  const problems = allMessages(error);
  if (problems.length === 0) return null;
  return (
    <div className="data-feedback data-feedback--error" role="alert">
      <strong>請修正以下 {problems.length} 個問題</strong>
      <ul>
        {problems.map(({ path, message }, index) => (
          <li key={`${path}-${index}`}>
            {path ? (
              <button
                type="button"
                className="data-feedback__jump"
                onClick={() => jumpTo(path)}
              >
                {`${labelOf(path)}：${message}`}
              </button>
            ) : (
              message
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 欄位旁的錯誤訊息。 */
export function FieldError({ error, path }: { error: unknown; path: string }) {
  const messages = messagesAt(error, path);
  if (messages.length === 0) return null;
  return (
    <span className="data-feedback__field">
      {messages.map((message) => (
        <span key={message}>{message}</span>
      ))}
    </span>
  );
}
