import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type { ReliabilityBinding } from '../model/reliability';
import {
  loadBindings,
  loadResults,
  removeBinding,
  saveBinding,
} from './reliability-source';

export const bindingsQuery = queryOptions({
  queryKey: ['reliability', 'bindings'],
  queryFn: () => loadBindings(),
  refetchOnMount: 'always',
});

export const resultsQuery = queryOptions({
  queryKey: ['reliability', 'results'],
  queryFn: () => loadResults(),
  refetchOnMount: 'always',
  refetchInterval: 60_000,
});

export type ReliabilityChanges = {
  readonly saved: readonly (readonly [string, Required<ReliabilityBinding>])[];
  readonly removed: readonly string[];
};

/** 只送出有變更的設備；不論成敗都重新讀取伺服器的內容。 */
export function useSaveReliability() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ saved, removed }: ReliabilityChanges) => {
      for (const [id, binding] of saved) await saveBinding(id, binding);
      for (const id of removed) await removeBinding(id);
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ['reliability'] }),
  });
}
