import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { energySettingsQuery, type EnergySettings } from '../api/energy-store';

/** 虛擬電表與卡片順序讀取完成後才顯示能源畫面；其他人儲存後重新讀取時跟著更新。 */
export function EnergyGate({
  children,
}: {
  children: (settings: EnergySettings) => ReactNode;
}) {
  const { data, isError, error, refetch } = useQuery(energySettingsQuery);
  if (data) return children(data);
  return isError ? (
    <LoadError what="能源設定" error={error} onRetry={() => void refetch()} />
  ) : (
    <LoadingBlock what="能源設定" minHeight={200} />
  );
}
