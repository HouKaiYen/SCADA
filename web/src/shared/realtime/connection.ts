import type { PageChanges, PageSample } from './merge-samples';

/** 連線所需的 SignalR 操作；測試以假物件替代。 */
export type HubLike = {
  start(): Promise<void>;
  stop(): Promise<void>;
  invoke(method: string, ...args: unknown[]): Promise<unknown>;
  on(event: string, handler: (...args: unknown[]) => void): void;
  off(event: string, handler: (...args: unknown[]) => void): void;
  onreconnecting(callback: (error?: Error) => void): void;
  onreconnected(callback: (connectionId?: string) => void): void;
  onclose(callback: (error?: Error) => void): void;
};

/** idle 未啟動或已停止、connecting 第一次連線中、reconnecting 斷線後重新連線中、disconnected 中斷等待重試。 */
export type RealtimeStatus =
  'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

/**
 * 單一即時連線：管理狀態並通知訂閱者。SignalR 內建的自動重連放棄或第一次連不上時，
 * 每隔 retryDelayMs 重新連線；斷線後恢復時通知各畫面重新讀取完整狀態（伺服器不重播離線事件）。
 */
export class RealtimeConnection {
  private current: RealtimeStatus = 'idle';
  private readonly listeners = new Set<() => void>();
  private readonly recovered = new Set<() => void>();
  private retry: ReturnType<typeof setTimeout> | undefined;
  private wasConnected = false;
  private stopped = true;

  constructor(
    private readonly hub: HubLike,
    private readonly retryDelayMs = 5000,
  ) {
    hub.onreconnecting(() => this.set('reconnecting'));
    hub.onreconnected(() => {
      this.set('connected');
      this.notifyRecovered();
    });
    hub.onclose(() => {
      if (this.stopped) return;
      this.set('disconnected');
      this.scheduleRetry();
    });
  }

  get status() {
    return this.current;
  }

  /** 狀態變更時通知（供 useSyncExternalStore 使用），回傳取消函式。 */
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** 斷線恢復後呼叫，用來重新讀取畫面快照與重新訂閱，回傳取消函式。 */
  onReconnected(callback: () => void) {
    this.recovered.add(callback);
    return () => void this.recovered.delete(callback);
  }

  on<T extends unknown[]>(event: string, handler: (...args: T) => void) {
    const wrapped = handler as unknown as (...args: unknown[]) => void;
    this.hub.on(event, wrapped);
    return () => this.hub.off(event, wrapped);
  }

  invoke(method: string, ...args: unknown[]) {
    return this.hub.invoke(method, ...args);
  }

  async start() {
    this.stopped = false;
    if (this.current === 'idle') this.set('connecting');
    try {
      await this.hub.start();
    } catch {
      if (this.stopped) return;
      this.set('disconnected');
      this.scheduleRetry();
      return;
    }
    if (this.stopped) return;
    this.set('connected');
    if (this.wasConnected) this.notifyRecovered();
    this.wasConnected = true;
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    this.retry = undefined;
    this.wasConnected = false;
    this.set('idle');
    await this.hub.stop();
  }

  private scheduleRetry() {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.start(), this.retryDelayMs);
  }

  private notifyRecovered() {
    this.recovered.forEach((callback) => callback());
  }

  private set(status: RealtimeStatus) {
    if (this.current === status) return;
    this.current = status;
    this.listeners.forEach((listener) => listener());
  }
}

/**
 * 訂閱一個圖控頁面的即時讀值（後端 SubscribePage）。只轉交該頁的變更；
 * 收到 PageSnapshotRequired 或斷線恢復時要求重讀快照，恢復後也重新訂閱。回傳取消函式。
 */
export function subscribePage(
  connection: RealtimeConnection,
  page: string,
  handlers: {
    readonly onChanges: (changes: PageChanges) => void;
    readonly onSnapshotRequired: () => void;
  },
) {
  const subscribe = () =>
    connection.invoke('SubscribePage', page).catch(handlers.onSnapshotRequired);
  const cleanups = [
    connection.on('PagePointSamplesChanged', (changes: PageChanges) => {
      if (changes.page === page) handlers.onChanges(changes);
    }),
    connection.on('PageSnapshotRequired', handlers.onSnapshotRequired),
    connection.onReconnected(() => {
      handlers.onSnapshotRequired();
      void subscribe();
    }),
  ];
  void subscribe();
  return () => {
    cleanups.forEach((cleanup) => cleanup());
    void connection.invoke('UnsubscribePage').catch(() => undefined);
  };
}

/** 伺服器推送的 ScreenPointSamplesChanged 內容。 */
export type ScreenChanges = {
  readonly screen: string;
  readonly changes: readonly PageSample[];
};

/**
 * 訂閱一個監控畫面的即時讀值（後端 SubscribeScreen，例如 `page:hvac:{頁面識別碼}`）。
 * 一條連線同時只訂閱一個畫面；只轉交該畫面的變更。收到該畫面的 ScreenSnapshotRequired、
 * 訂閱被拒或斷線恢復時要求重讀快照，恢復後也重新訂閱；訂閱時連線尚未啟動者，第一次連上後補訂閱。
 * 監控總覽（`overview`）的彙總以 onOverview 接收，位址原始值（`diagnostic:`）以 onReadings 接收。回傳取消函式。
 */
export function subscribeScreen(
  connection: RealtimeConnection,
  screen: string,
  handlers: {
    readonly onChanges: (changes: ScreenChanges) => void;
    readonly onSnapshotRequired: () => void;
    readonly onOverview?: (summary: unknown) => void;
    readonly onReadings?: (readings: unknown) => void;
  },
) {
  const subscribe = () =>
    connection
      .invoke('SubscribeScreen', screen)
      .catch(handlers.onSnapshotRequired);
  const cleanups = [
    connection.on('ScreenPointSamplesChanged', (changes: ScreenChanges) => {
      if (changes.screen === screen) handlers.onChanges(changes);
    }),
    connection.on('ScreenSnapshotRequired', (event: { screen: string }) => {
      if (event.screen === screen) handlers.onSnapshotRequired();
    }),
    connection.onReconnected(() => {
      handlers.onSnapshotRequired();
      void subscribe();
    }),
    ...(screen === 'overview'
      ? [
          connection.on('OverviewChanged', (summary: unknown) =>
            handlers.onOverview?.(summary),
          ),
        ]
      : []),
    ...(screen.startsWith('diagnostic:')
      ? [
          connection.on('ModuleReadingsChanged', (readings: unknown) =>
            handlers.onReadings?.(readings),
          ),
        ]
      : []),
  ];
  // 連線尚未啟動時訂閱會失敗，第一次連上時補訂閱（之後的斷線恢復由 onReconnected 處理）
  if (connection.status === 'idle' || connection.status === 'connecting') {
    const stopWaiting = connection.subscribe(() => {
      if (connection.status !== 'connected') return;
      stopWaiting();
      handlers.onSnapshotRequired();
      void subscribe();
    });
    cleanups.push(stopWaiting);
  }
  void subscribe();
  return () => {
    cleanups.forEach((cleanup) => cleanup());
    void connection.invoke('UnsubscribeScreen').catch(() => undefined);
  };
}
