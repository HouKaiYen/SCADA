const key = 'scada.handled-alarms';
/** 只需涵蓋仍可能未確認的警報，保留最近的即可 */
const limit = 500;

/** 這個分頁中已關閉通知或已確認的警報；重新整理後不再重複通知。 */
export function loadHandled(): ReadonlySet<string> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(stored) ? (stored as string[]) : []);
  } catch {
    return new Set();
  }
}

export function markHandled(id: string) {
  const ids = [...new Set([...loadHandled(), id])].slice(-limit);
  sessionStorage.setItem(key, JSON.stringify(ids));
}
