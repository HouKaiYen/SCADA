import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { communicationQuery } from '../api/communication-queries';

/** 通訊設定載入完成後才顯示內容；只用於可讀取通訊設定的工程人員。 */
export function CommunicationGate({
  children,
  passive = false,
}: {
  children: ReactNode;
  /** 僅供查看：不讀取工程資料 */
  passive?: boolean;
}) {
  const communication = useQuery({
    ...communicationQuery,
    enabled: !passive,
  });
  if (communication.data || passive) return children;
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
