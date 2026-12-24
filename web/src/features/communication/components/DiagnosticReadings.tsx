import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useScreenSubscription } from '@/shared/realtime';
import {
  diagnosticScreen,
  lastReadAt,
  loadModuleReadings,
  maxLiveModules,
  mergeReadings,
  pushedReadings,
  readingsOf,
  type ModuleReadings,
  type ModuleReadingsPush,
} from '../api/module-readings-source';
import { readingsKey } from '../api/communication-queries';

type Diagnostics = {
  /** 位址表展開期間登記模組，回傳收起時呼叫的函式 */
  readonly watch: (moduleId: string) => () => void;
  readonly open: readonly string[];
  readonly pushed: Readonly<Record<string, ModuleReadings>>;
};

const DiagnosticsContext = createContext<Diagnostics>({
  watch: () => () => undefined,
  open: [],
  pushed: {},
});

/**
 * ② 展開中的模組共用一個診斷訂閱（一條即時連線只能訂閱一個畫面）：
 * 展開或收起時以新清單重新訂閱，收起全部或離開頁面即停止。
 */
export function DiagnosticReadingsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState<readonly string[]>([]);
  const [pushed, setPushed] = useState<Record<string, ModuleReadings>>({});

  const watch = useCallback((moduleId: string) => {
    setOpen((ids) => [...ids.filter((id) => id !== moduleId), moduleId]);
    return () => {
      setOpen((ids) => ids.filter((id) => id !== moduleId));
      setPushed((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id]) => id !== moduleId),
        ),
      );
    };
  }, []);

  useScreenSubscription(diagnosticScreen(open), {
    onChanges: () => undefined,
    onReadings: (value) => {
      const push = value as ModuleReadingsPush;
      setPushed((current) => ({
        ...current,
        [push.moduleId]: mergeReadings(
          current[push.moduleId] ?? {},
          pushedReadings(push),
        ),
      }));
    },
    // 改訂閱、重新連線或畫面內容變更時，以快照補上沒收到的期間
    onSnapshotRequired: () =>
      void queryClient.invalidateQueries(
        { queryKey: readingsKey },
        { cancelRefetch: false },
      ),
  });

  return (
    <DiagnosticsContext value={{ watch, open, pushed }}>
      {children}
    </DiagnosticsContext>
  );
}

/** 一個模組位址表的原始值：快照加即時推送。moduleId 為 null（BACnet 設備）時沒有讀值。 */
export function useModuleReadings(moduleId: string | null) {
  const { watch, open, pushed } = useContext(DiagnosticsContext);
  useEffect(() => (moduleId ? watch(moduleId) : undefined), [moduleId, watch]);
  const query = useQuery({
    queryKey: [...readingsKey, moduleId],
    queryFn: () => loadModuleReadings(moduleId!),
    enabled: moduleId !== null,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const merged = mergeReadings(
    query.data ?? {},
    (moduleId && pushed[moduleId]) || {},
  );
  const position = moduleId ? open.indexOf(moduleId) : -1;
  return {
    readings: readingsOf(merged),
    readAt: lastReadAt(merged),
    loading: query.isLoading,
    error: query.error,
    retry: () => void query.refetch(),
    /** 超過訂閱上限的模組只有展開時的快照 */
    paused: position >= 0 && position < open.length - maxLiveModules,
  };
}
