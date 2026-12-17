import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { siteQuery } from '../api/site-queries';

/** 案場配置載入完成後才顯示內容；讀取失敗時只在這個區塊顯示原因與重新讀取。 */
export function SiteConfigGate({ children }: { children: ReactNode }) {
  const site = useQuery(siteQuery);
  if (site.data) return children;
  if (site.isError)
    return (
      <LoadError
        what="案場配置"
        error={site.error}
        onRetry={() => void site.refetch()}
      />
    );
  return <LoadingBlock what="案場配置" minHeight={200} />;
}
