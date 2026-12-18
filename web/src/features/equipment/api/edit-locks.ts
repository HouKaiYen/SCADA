import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  claimEditLock,
  loadEditLocks,
  releaseEditLock,
} from './edit-locks-source';

/** 這個分頁對某台設備的編輯登記狀態。 */
export type ClaimState =
  | { readonly status: 'checking' }
  | { readonly status: 'held' }
  | { readonly status: 'blocked'; readonly holder: string }
  | { readonly status: 'idle' };

const renewMs = 60_000;
const idleMs = 5 * 60_000;
const retryMs = 10_000;
const activityEvents = ['pointerdown', 'keydown', 'input', 'change'] as const;

/**
 * 編輯某台設備期間持有登記：開始時取得；持有時每分鐘續期，但超過 5 分鐘沒有操作就釋放並停止續期，
 * 使用者回來操作時再取得；被他人持有時每 10 秒再試；停止時（離開設備、切換步驟、關閉分頁）釋放。
 * 回傳停止函式與「立即重新確認」（例如被接手後）。
 */
export function watchEditClaim(
  equipmentId: string,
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
      const result = await claimEditLock(equipmentId);
      held = result.held;
      if (stopped) return;
      emit(
        result.held
          ? { status: 'held' }
          : { status: 'blocked', holder: result.holder },
      );
      schedule(result.held ? renewMs : retryMs);
    } catch {
      // 連線失敗：維持原狀，下次再試
      schedule(retryMs);
    } finally {
      busy = false;
    }
  }

  async function tick() {
    if (held && Date.now() - lastActive >= idleMs) {
      held = false;
      emit({ status: 'idle' });
      await releaseEditLock(equipmentId).catch(() => undefined);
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
  void claim();

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    activityEvents.forEach((name) =>
      window.removeEventListener(name, touch, true),
    );
    window.removeEventListener('pagehide', leave);
    if (held) void releaseEditLock(equipmentId).catch(() => undefined);
  }
  return { stop, recheck: () => void claim() };
}

/** 設備編輯登記的目前狀態：這個設備由誰持有。 */
export function useEditClaim(equipmentId: string | undefined): {
  readonly state: ClaimState;
  readonly recheck: () => void;
} {
  // 狀態連同設備代號一起存，切換設備時舊設備的狀態自然不適用，不必在效果裡重設
  const [entry, setEntry] = useState<{ id: string; state: ClaimState }>();
  const watcher = useRef<ReturnType<typeof watchEditClaim>>(undefined);
  useEffect(() => {
    if (!equipmentId) return;
    const current = watchEditClaim(equipmentId, (state) =>
      setEntry({ id: equipmentId, state }),
    );
    watcher.current = current;
    return current.stop;
  }, [equipmentId]);
  return {
    state:
      entry && entry.id === equipmentId ? entry.state : { status: 'checking' },
    recheck: () => watcher.current?.recheck(),
  };
}

/** 全部設備的編輯登記，設備步驟開啟時每 10 秒更新。 */
export function useEditLocks() {
  return useQuery({
    queryKey: ['equipment', 'edit-locks'],
    queryFn: loadEditLocks,
    refetchInterval: retryMs,
    retry: false,
  });
}
