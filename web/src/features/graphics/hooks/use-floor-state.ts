import { useState } from 'react';

/** 各頁面各自保存的示範狀態。 */
export function useFloorState<T>(pageId: string, initial: T) {
  const [byFloor, setByFloor] = useState<Partial<Record<string, T>>>({});
  const value = byFloor[pageId] ?? initial;
  function update(next: T | ((current: T) => T)) {
    setByFloor((current) => {
      const previous = current[pageId] ?? initial;
      return {
        ...current,
        [pageId]:
          typeof next === 'function'
            ? (next as (current: T) => T)(previous)
            : next,
      };
    });
  }
  return [value, update] as const;
}
