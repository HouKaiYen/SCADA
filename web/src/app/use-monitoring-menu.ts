import { useState } from 'react';

export const monitoringMenuId = 'monitoring-menu';

/** 監控選單是否收合，預設展開；記在這台瀏覽器。 */
const preferenceKey = 'scada-monitoring-menu-collapsed';

export function useMonitoringMenu() {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(preferenceKey) === 'true',
  );
  return {
    collapsed,
    toggle() {
      setCollapsed(!collapsed);
      localStorage.setItem(preferenceKey, String(!collapsed));
    },
  };
}
