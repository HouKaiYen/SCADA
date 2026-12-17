import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { communicationQuery } from '../api/communication-queries';

/** 通訊設定載入完成後才顯示內容；只用於可讀取通訊設定的工程人員。 */
export function CommunicationGate({ children }: { children: ReactNode }) {
  const communication = useQuery(communicationQuery);
  if (communication.data) return children;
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
