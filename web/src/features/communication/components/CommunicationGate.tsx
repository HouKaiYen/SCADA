import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { communicationQuery } from '../api/communication-queries';

/** 需要完整資料的頁面，通訊設定載入完成後才顯示內容；只用於可讀取通訊設定的工程人員。 */
export function CommunicationGate({
  children,
  needed = true,
  passive = false,
}: {
  children: ReactNode;
  /** 目前頁面是否需要完整資料 */
  needed?: boolean;
  /** 僅供查看：不讀取工程資料 */
  passive?: boolean;
}) {
  const loaded =
    useQueryClient().getQueryData(communicationQuery.queryKey) !== undefined;
  const communication = useQuery({
    ...communicationQuery,
    enabled: !passive && (needed || loaded),
  });
  if (communication.data || passive || !needed) return children;
  if (communication.isError)
    return (
      <LoadError
        what="通訊設定"
        error={communication.error}
        onRetry={() => void communication.refetch()}
      />
    );
  return <LoadingBlock what="通訊設定" minHeight={200} />;
}
