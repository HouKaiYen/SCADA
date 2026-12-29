import { useState } from 'react';

/** 使用者自己的自動跳頁開關，預設關閉；記在這台瀏覽器。 */
const preferenceKey = 'scada-preview-auto-jump';

export function useAutoJumpPreference() {
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem(preferenceKey) === 'true',
  );
  return [
    enabled,
    (next: boolean) => {
      setEnabled(next);
      localStorage.setItem(preferenceKey, String(next));
    },
  ] as const;
}
