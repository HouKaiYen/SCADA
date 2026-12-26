import { useQuery } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import { Toast } from '@/shared/ui';
import { useAcknowledgeAlarm } from './use-acknowledge-alarm';

/** 逐則確認的按鈕動作與失敗提示；沒有確認權限時不提供動作。 */
export function useAcknowledgeButton() {
  const { data: session } = useQuery(sessionQuery);
  const acknowledge = useAcknowledgeAlarm();
  return {
    onAcknowledge: (id: string) =>
      session?.canControl ? () => acknowledge.mutate(id) : undefined,
    failure: acknowledge.isError && (
      <Toast
        key={acknowledge.submittedAt}
        tone="error"
        sticky
        title="確認失敗，請再試一次。"
        onClose={() => acknowledge.reset()}
      />
    ),
  };
}
