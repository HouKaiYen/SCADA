import { useEffect, useState } from 'react';
import {
  chooseAlarmDestination,
  destinationForAlarm,
} from './alarm-navigation';
import { request, type Alarm } from './alarm-api';

const preferenceKey = 'scada.autoAlarmNavigation';
const viewedKey = 'scada.viewedAlarmEvents';

export function useAutomaticAlarmNavigation(canControl: boolean) {
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem(preferenceKey) === 'true',
  );

  function change(value: boolean) {
    localStorage.setItem(preferenceKey, String(value));
    setEnabled(value);
  }

  useEffect(() => {
    if (!enabled || !canControl) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let viewed = new Set(
      (sessionStorage.getItem(viewedKey) ?? '').split(',').filter(Boolean),
    );

    async function poll() {
      try {
        const alarms = await request<Alarm[]>('/api/alarms/live', {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const activeIds = new Set(
          alarms.filter((alarm) => !alarm.recoveredAt).map((alarm) => alarm.id),
        );
        viewed = new Set([...viewed].filter((id) => activeIds.has(id)));
        const current =
          window.location.pathname.match(/^\/events\/([a-fA-F0-9-]+)$/)?.[1] ??
          new URLSearchParams(window.location.search).get('alarm') ??
          undefined;
        const next = chooseAlarmDestination(alarms, viewed, current);
        if (next) {
          const target = destinationForAlarm(next);
          if (target) {
            viewed.add(next.id);
            sessionStorage.setItem(viewedKey, [...viewed].join(','));
            const url = new URL(target, window.location.origin);
            if (url.pathname.startsWith('/graphics/'))
              url.searchParams.set('alarm', next.id);
            window.location.assign(url);
          }
        } else {
          sessionStorage.setItem(viewedKey, [...viewed].join(','));
        }
      } catch {
        // Leave the current view in place during a failed poll.
      } finally {
        if (!controller.signal.aborted)
          timer = setTimeout(() => void poll(), 2500);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [canControl, enabled]);

  return { enabled, change };
}
