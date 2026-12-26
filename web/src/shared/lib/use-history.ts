import { useEffect, useLayoutEffect, useRef } from 'react';

/** 編輯內容的復原／重做步驟與 Ctrl+Z、Ctrl+Y 快捷鍵；內容由使用端保存。 */
export function useHistory<T>({
  value,
  onChange,
  readOnly = false,
  onRestore,
}: {
  value: T;
  onChange: (next: T) => void;
  readOnly?: boolean;
  /** 復原或重做前呼叫 */
  onRestore?: () => void;
}) {
  const historyRef = useRef<{ past: T[]; future: T[]; step?: string }>({
    past: [],
    future: [],
  });
  const latestRef = useRef({ value, onChange, onRestore });

  useLayoutEffect(() => {
    latestRef.current = { value, onChange, onRestore };
  });

  /** 把指定的內容記為上一步。 */
  function record(previous: T) {
    historyRef.current = {
      past: [...historyRef.current.past, previous],
      future: [],
    };
  }

  /** 套用變更並記下一步；step 與前一次相同時併入同一步，例如連續輸入文字。 */
  function commit(next: T, step?: string) {
    if (step === undefined || step !== historyRef.current.step) record(value);
    historyRef.current.step = step;
    onChange(next);
  }

  useEffect(() => {
    if (readOnly) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]'))
        return;
      // 中文輸入法開啟時 key 不是字母，另以實體鍵位判斷
      const pressed = (letter: string) =>
        event.key.toLowerCase() === letter ||
        event.code === `Key${letter.toUpperCase()}`;
      const { past, future } = historyRef.current;
      const { value: current } = latestRef.current;
      let restored: T;
      if (pressed('z') && !event.shiftKey) {
        if (!past.length) return;
        restored = past[past.length - 1];
        historyRef.current = {
          past: past.slice(0, -1),
          future: [current, ...future],
        };
      } else if (pressed(event.shiftKey ? 'z' : 'y')) {
        if (!future.length) return;
        restored = future[0];
        historyRef.current = {
          past: [...past, current],
          future: future.slice(1),
        };
      } else return;
      event.preventDefault();
      latestRef.current.onRestore?.();
      latestRef.current.onChange(restored);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readOnly]);

  return { commit, record };
}
