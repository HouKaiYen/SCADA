import { useEffect, useState } from 'react';
import type { SitePlan } from '../model/site-plan';
import { loadedPlanSrc, loadPlanSrc } from '../api/site-plan-store';

/** 圖檔網址；讀取中為 undefined，圖檔遺失為 null。 */
export function usePlanSrc(plan: SitePlan | null | undefined) {
  const id = plan?.id;
  const [loaded, setLoaded] = useState<{ id: string; src: string | null }>();
  useEffect(() => {
    if (id === undefined || loadedPlanSrc(id)) return;
    let current = true;
    const finish = (src: string | null) => {
      if (current) setLoaded({ id, src });
    };
    loadPlanSrc(id).then(
      (src) => finish(src ?? null),
      () => finish(null),
    );
    return () => {
      current = false;
    };
  }, [id]);
  if (id === undefined) return null;
  return loadedPlanSrc(id) ?? (loaded?.id === id ? loaded.src : undefined);
}
