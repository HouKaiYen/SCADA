import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import {
  subscribeScreen,
  type RealtimeConnection,
  type ScreenChanges,
} from './connection';

const RealtimeContext = createContext<RealtimeConnection | null>(null);

/** 提供登入後唯一的即時連線給各監控畫面。 */
export function RealtimeProvider({
  connection,
  children,
}: {
  connection: RealtimeConnection;
  children: ReactNode;
}) {
  return <RealtimeContext value={connection}>{children}</RealtimeContext>;
}

/** 登入後唯一的即時連線；沒有提供時為 null。 */
export const useRealtime = () => useContext(RealtimeContext);

/**
 * 訂閱目前顯示的監控畫面；screen 為 null（例如編輯中）時不訂閱。
 * 換到另一個畫面時，未訂閱期間的讀值可能過時，所以同時要求重讀快照。
 */
export function useScreenSubscription(
  screen: string | null,
  handlers: {
    readonly onChanges: (changes: ScreenChanges) => void;
    readonly onSnapshotRequired: () => void;
    readonly onOverview?: (summary: unknown) => void;
    readonly onReadings?: (readings: unknown) => void;
  },
) {
  const connection = useContext(RealtimeContext);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (!connection || !screen) return;
    if (previous.current !== null && previous.current !== screen)
      latest.current.onSnapshotRequired();
    previous.current = screen;
    return subscribeScreen(connection, screen, {
      onChanges: (changes) => latest.current.onChanges(changes),
      onSnapshotRequired: () => latest.current.onSnapshotRequired(),
      onOverview: (summary) => latest.current.onOverview?.(summary),
      onReadings: (readings) => latest.current.onReadings?.(readings),
    });
  }, [connection, screen]);
}
