import { useEffect, useRef, useState } from 'react';
import { controlPoint } from '../api/point-control';
import { readingVersion } from '../api/equipment-store';

/** 送出成功後等待設備回報新讀值的時間；超過仍無變化就回到實際讀值。 */
export const settleTime = 10_000;

type Sent<T> = { readonly shown: T; readonly version: string | undefined };

/**
 * 控制送出後先顯示送出的值，直到設備有較新的讀值、送出失敗或等待逾時，
 * 之後一律以讀值為準，才看得到排程、連動或其他電腦造成的變化。
 */
export function useSentValues<T>() {
  const [sent, setSent] = useState<Readonly<Record<string, Sent<T>>>>({});
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach(clearTimeout);
  }, []);

  /** 仍待設備回報的送出值；沒有時為 undefined。 */
  function sentValue(pointId: string) {
    const entry = sent[pointId];
    return entry && entry.version === readingVersion(pointId)
      ? entry.shown
      : undefined;
  }

  async function send(pointId: string, shown: T, value: number) {
    const entry = { shown, version: readingVersion(pointId) };
    // 只收回自己這一次，不影響之後再送出的值
    const forget = () =>
      setSent((current) => {
        if (current[pointId] !== entry) return current;
        const rest = { ...current };
        delete rest[pointId];
        return rest;
      });
    setSent((current) => ({ ...current, [pointId]: entry }));
    try {
      await controlPoint(pointId, value);
    } catch (error) {
      forget();
      throw error;
    }
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      forget();
    }, settleTime);
    timers.current.add(timer);
  }

  /** 不再顯示送出的值，改以讀值為準。 */
  function clear(pointId: string) {
    setSent((current) => {
      const rest = { ...current };
      delete rest[pointId];
      return rest;
    });
  }

  return { sentValue, send, clear };
}
