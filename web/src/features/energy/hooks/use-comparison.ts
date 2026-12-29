import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { sessionQuery } from '@/features/auth';
import type { MeterKind } from '@/features/equipment';
import { saveFailure } from '@/shared/api';
import {
  comparisonQuery,
  saveComparison,
  type Comparison,
} from '../api/analysis';
import type { Subject } from '../model/energy-analysis';

export type Selection = {
  readonly subjectIds: readonly string[];
  readonly totalId: string | null;
};

/** 比較對象與總表：登入者的選擇存到帳號，不登入的訪客只在目前畫面有效。 */
export function useComparison(kind: MeterKind, subjects: readonly Subject[]) {
  const { data: session } = useQuery(sessionQuery);
  const signedIn = !!session;
  const saved = useQuery({ ...comparisonQuery(kind), enabled: signedIn });
  const [chosen, setChosen] = useState<Selection>();
  // 同一範圍的儲存依序送出，連續勾選時以最後一次為準
  const save = useMutation({
    mutationFn: (next: Comparison) => saveComparison(kind, next),
    scope: { id: `meter-comparison-${kind}` },
    onSuccess: (_, next, _result, { client }) =>
      client.setQueryData(comparisonQuery(kind).queryKey, next),
  });
  const exists = (id: string | null) => subjects.some((item) => item.id === id);
  const stored = saved.data?.subjectIds;
  const selection: Selection =
    chosen ??
    (stored
      ? { subjectIds: stored, totalId: saved.data!.totalId }
      : // 沒有選過：全選，總表為第一個虛擬電表
        {
          subjectIds: subjects.map(({ id }) => id),
          totalId: subjects.find(({ virtual }) => virtual)?.id ?? null,
        });
  return {
    loading: signedIn && saved.isPending,
    selection,
    problem: save.isError ? saveFailure(save.error) : '',
    change(patch: Partial<Selection>) {
      const next = { ...selection, ...patch };
      // 已刪除的表不再送出
      const valid = {
        subjectIds: next.subjectIds.filter(exists),
        totalId: exists(next.totalId) ? next.totalId : null,
      };
      setChosen(valid);
      if (signedIn) save.mutate(valid);
    },
  };
}
