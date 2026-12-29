import { useQuery } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import { buttonsQuery } from '@/features/virtual-buttons';

/** 虛擬按鍵列是否已確定要不要顯示；讀不到時不擋住圖面。 */
export function useVirtualButtonsReady() {
  const { data: session } = useQuery(sessionQuery);
  const buttons = useQuery({
    ...buttonsQuery,
    enabled: !!session && !session.visitor,
  });
  return !buttons.isLoading || buttons.failureCount > 0;
}
