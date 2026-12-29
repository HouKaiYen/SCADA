import { useEffect, useRef, useState } from 'react';
import { ConflictError, onLockRejected } from '@/shared/api';

/** 這個分頁對某個對象（設備、圖控頁面）的編輯登記狀態。 */
export type ClaimState =
  | { readonly status: 'checking' }
  | { readonly status: 'held' }
  | { readonly status: 'blocked'; readonly holder: string }
  | { readonly status: 'idle' };

/** 取得或續期的結果：自己持有，或被某人持有。 */
export type ClaimResult =
  { readonly held: true } | { readonly held: false; readonly holder: string };

/** 可登記編輯的對象：如何取得（續期）與釋放。 */
export type LockTarget = {
  readonly claim: () => Promise<ClaimResult>;
  readonly release: () => Promise<void>;
};

const renewMs = 60_000;
const idleMs = 5 * 60_000;
export const lockRetryMs = 10_000;
const activityEvents = ['pointerdown', 'keydown', 'input', 'change'] as const;

/** 把取得登記的請求轉為結果；他人持有時回報持有者，其他錯誤照常丟出。 */
export async function claimResult(
  request: Promise<unknown>,
): Promise<ClaimResult> {
  try {
    await request;
    return { held: true };
  } catch (error) {
    if (error instanceof ConflictError && error.code === 'lockedByOther')
      return {
        held: false,
        holder: String(
          (error.users as { user?: unknown } | undefined)?.user ?? '',
        ),
      };
    throw error;
  }
}

/**
 * 編輯某個對象期間持有登記：開始時取得；持有時每分鐘續期，但超過 5 分鐘沒有操作就釋放並停止續期，
 * 使用者回來操作時再取得；被他人持有時每 10 秒再試；寫入被登記擋下時立即重新確認；
 * 停止時（離開、切換步驟、關閉分頁）釋放。回傳停止函式與「立即重新確認」（例如被接手後）。
 */
export function watchClaim(
  target: LockTarget,
  onState: (state: ClaimState) => void,
): { stop: () => void; recheck: () => void } {
  let stopped = false;
  let held = false;
  let busy = false;
  let lastActive = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  let idle = false;
  const emit = (state: ClaimState) => {
    idle = state.status === 'idle';
    if (!stopped) onState(state);
  };
  const schedule = (delay: number) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void tick(), delay);
  };

  async function claim() {
    if (busy) return;
    busy = true;
    try {
      const result = await target.claim();
      held = result.held;
      if (stopped) {
        // 送出期間已離開：剛取得的登記不留著佔住別人
        if (held) void target.release().catch(() => undefined);
        return;
      }
      emit(
        result.held
          ? { status: 'held' }
          : { status: 'blocked', holder: result.holder },
      );
      schedule(result.held ? renewMs : lockRetryMs);
    } catch {
      // 連線失敗：維持原狀，下次再試
      schedule(lockRetryMs);
    } finally {
      busy = false;
    }
  }

  async function tick() {
    if (held && Date.now() - lastActive >= idleMs) {
      held = false;
      emit({ status: 'idle' });
      await target.release().catch(() => undefined);
      return;
    }
    await claim();
  }

  const touch = () => {
    lastActive = Date.now();
    if (!held && !busy && !stopped && idle) void claim();
  };
  const leave = () => stop();
  activityEvents.forEach((name) => window.addEventListener(name, touch, true));
  window.addEventListener('pagehide', leave);
  const unsubscribe = onLockRejected(() => void claim());
  void claim();

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    activityEvents.forEach((name) =>
      window.removeEventListener(name, touch, true),
    );
    window.removeEventListener('pagehide', leave);
    unsubscribe();
    if (held) void target.release().catch(() => undefined);
  }
  return { stop, recheck: () => void claim() };
}

/**
 * 某個對象目前的登記狀態。key 為 undefined 時不登記；targetOf 須是固定的函式。
 * onRegained 在原本被他人持有、現在改由自己持有時呼叫（畫面上的內容可能已過時）。
 */
export function useClaim(
  key: string | undefined,
  targetOf: (key: string) => LockTarget,
  onRegained?: () => void,
): {
  readonly state: ClaimState;
  readonly recheck: () => void;
} {
  // 狀態連同代號一起存，切換對象時舊的狀態自然不適用，不必在效果裡重設
  const [entry, setEntry] = useState<{ key: string; state: ClaimState }>();
  const watcher = useRef<ReturnType<typeof watchClaim>>(undefined);
  const regained = useRef(onRegained);
  useEffect(() => {
    regained.current = onRegained;
  });
  useEffect(() => {
    if (!key) return;
    let blocked = false;
    const current = watchClaim(targetOf(key), (state) => {
      if (blocked && state.status === 'held') regained.current?.();
      blocked = state.status === 'blocked';
      setEntry({ key, state });
    });
    watcher.current = current;
    return current.stop;
  }, [key, targetOf]);
  return {
    state: entry && entry.key === key ? entry.state : { status: 'checking' },
    recheck: () => watcher.current?.recheck(),
  };
}
