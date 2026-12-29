export type Parity = 'none' | 'even' | 'odd';
export type LinkStatus = 'online' | 'partial' | 'offline' | 'noData';

/** 掛載設備的點位品質計數。 */
export type QualityCount = { readonly good: number; readonly lost: number };

export type AttachedDevice = QualityCount & {
  readonly id: string;
  readonly name: string;
  readonly unitId: number;
};

type ConnectionBase = {
  readonly id: string;
  readonly devices: readonly AttachedDevice[];
  /** 等待回應的逾時（毫秒）；未設定為 1000 */
  readonly timeoutMs?: number;
  /** 逾時後的重試次數；未設定為 1 */
  readonly retries?: number;
  /** 每輪讀完後的休息時間（毫秒）；未設定時依通訊類型決定 */
  readonly roundPauseMs?: number;
  /** 同線還有其他設備正常時，斷線的設備隔多久再試（秒）；未設定為 10 */
  readonly retryAfterSeconds?: number;
  /** 前一次詢問結束到下一次詢問至少隔多久（毫秒）；未設定為 0 */
  readonly requestPauseMs?: number;
};

export const defaultTimeoutMs = 1000;
export const defaultRetries = 1;
export const networkRoundPauseMs = 100;
export const longestRoundPauseMs = 60000;

/** 序列線的速度已受鮑率限制，預設讀完立即再讀。 */
export const defaultRoundPauseMs = (transport: 'tcp' | 'rtu') =>
  transport === 'rtu' ? 0 : networkRoundPauseMs;

export type ModbusTcpConnection = ConnectionBase & {
  readonly transport: 'tcp';
  readonly host: string;
  readonly port: number;
};

export type ModbusRtuConnection = ConnectionBase & {
  readonly transport: 'rtu';
  readonly serialPort: string;
  readonly baudRate: number;
  readonly dataBits: 8;
  readonly parity: Parity;
  readonly stopBits: 1 | 2;
};

export type ModbusConnection = ModbusTcpConnection | ModbusRtuConnection;

/** 表單欄位以字串保存，儲存前驗證並轉換。 */
export type ConnectionDraft = {
  transport: 'tcp' | 'rtu';
  host: string;
  port: string;
  serialPort: string;
  baudRate: string;
  parity: string;
  stopBits: string;
  timeoutMs: string;
  retries: string;
  roundPauseMs: string;
  retryAfterSeconds: string;
  requestPauseMs: string;
};

export type ConnectionErrors = Partial<Record<keyof ConnectionDraft, string>>;

export const baudRates = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];

const defaultRetryAfterSeconds = 10;
const defaultRequestPauseMs = 0;

const parityCodes: Record<Parity, string> = { none: 'N', even: 'E', odd: 'O' };

const isInteger = (value: string) => /^\d+$/.test(value.trim());

export const roundPauseError = (value: string) =>
  isInteger(value) && Number(value) <= longestRoundPauseMs
    ? undefined
    : `每輪間隔須為 0–${longestRoundPauseMs} 毫秒的整數`;

/** 新增時切換通訊類型：間隔沒有改過就換成該類型的預設值。 */
export function withTransport(
  draft: ConnectionDraft,
  transport: 'tcp' | 'rtu',
): ConnectionDraft {
  const untouched =
    draft.roundPauseMs === String(defaultRoundPauseMs(draft.transport));
  return {
    ...draft,
    transport,
    roundPauseMs: untouched
      ? String(defaultRoundPauseMs(transport))
      : draft.roundPauseMs,
  };
}

export function validateConnection(
  draft: ConnectionDraft,
  existing: readonly ModbusConnection[],
  original?: ModbusConnection,
): ConnectionErrors {
  const errors: ConnectionErrors = {};
  const others = existing.filter((item) => item.id !== original?.id);
  if (original && original.transport !== draft.transport)
    errors.transport = '建立後不可變更通訊類型';
  const timeout = Number(draft.timeoutMs);
  if (!isInteger(draft.timeoutMs) || timeout < 100 || timeout > 10000)
    errors.timeoutMs = '逾時須為 100–10000 毫秒的整數';
  if (!isInteger(draft.retries) || Number(draft.retries) > 5)
    errors.retries = '重試須為 0–5 次';
  const pauseError = roundPauseError(draft.roundPauseMs);
  if (pauseError) errors.roundPauseMs = pauseError;
  const retryAfter = Number(draft.retryAfterSeconds);
  if (
    !isInteger(draft.retryAfterSeconds) ||
    retryAfter < 1 ||
    retryAfter > 3600
  )
    errors.retryAfterSeconds = '斷線後多久再試須為 1–3600 秒的整數';
  if (!isInteger(draft.requestPauseMs) || Number(draft.requestPauseMs) > 5000)
    errors.requestPauseMs = '每次詢問間隔須為 0–5000 毫秒的整數';

  if (draft.transport === 'tcp') {
    const host = draft.host.trim();
    const port = Number(draft.port);
    if (host === '') errors.host = 'IP 不可空白';
    if (!isInteger(draft.port) || port < 1 || port > 65535)
      errors.port = '連接埠須為 1–65535 的整數';
    const duplicate = others.find(
      (item) =>
        item.transport === 'tcp' &&
        item.host.toLowerCase() === host.toLowerCase() &&
        item.port === port,
    );
    if (!errors.host && !errors.port && duplicate)
      errors.host = `${host}:${port} 已被其他連線使用`;
    return errors;
  }

  const serialPort = draft.serialPort.trim().toUpperCase();
  if (!/^COM[1-9]\d*$/.test(serialPort))
    errors.serialPort = '序列埠須為 COM1、COM2 這類格式';
  else {
    const duplicate = others.find(
      (item) => item.transport === 'rtu' && item.serialPort === serialPort,
    );
    if (duplicate) errors.serialPort = `${serialPort} 已被其他連線使用`;
  }
  if (!isInteger(draft.baudRate) || Number(draft.baudRate) <= 0)
    errors.baudRate = '鮑率須為正整數';
  if (!(draft.parity in parityCodes))
    errors.parity = '同位元須為 none、even 或 odd';
  if (draft.stopBits !== '1' && draft.stopBits !== '2')
    errors.stopBits = '停止位元須為 1 或 2';
  return errors;
}

/** 連線的辨識文字；IP 與連接埠組合、序列埠皆不可重複。 */
export function connectionLabel(connection: ModbusConnection) {
  return connection.transport === 'tcp'
    ? `${connection.host}:${connection.port}`
    : connection.serialPort;
}

/** 逾時與重試的摘要，例如「1000 毫秒｜重試 1」。 */
export function timingLabel(connection: ModbusConnection) {
  return `${connection.timeoutMs ?? defaultTimeoutMs} 毫秒｜重試 ${connection.retries ?? defaultRetries}`;
}

/** 連線表的欄位文字：逾時、重試與各種間隔改過預設值時才附上，不另佔一欄。 */
export function withTiming(text: string, connection: ModbusConnection) {
  const custom =
    (connection.timeoutMs ?? defaultTimeoutMs) !== defaultTimeoutMs ||
    (connection.retries ?? defaultRetries) !== defaultRetries;
  const pause = connection.roundPauseMs;
  const retryAfter = connection.retryAfterSeconds ?? defaultRetryAfterSeconds;
  const requestPause = connection.requestPauseMs ?? defaultRequestPauseMs;
  return [
    text,
    ...(custom ? [timingLabel(connection)] : []),
    ...(pause !== undefined &&
    pause !== defaultRoundPauseMs(connection.transport)
      ? [`間隔 ${pause} 毫秒`]
      : []),
    ...(retryAfter !== defaultRetryAfterSeconds
      ? [`斷線後 ${retryAfter} 秒再試`]
      : []),
    ...(requestPause !== defaultRequestPauseMs
      ? [`詢問間隔 ${requestPause} 毫秒`]
      : []),
  ].join('｜');
}

/** 通訊狀態換成品質計數，讓既有的彙總規則沿用。 */
export const countsOf = (status: LinkStatus) =>
  status === 'online'
    ? { good: 1, lost: 0 }
    : status === 'offline'
      ? { good: 0, lost: 1 }
      : status === 'partial'
        ? { good: 1, lost: 1 }
        : { good: 0, lost: 0 };

/** 依點位品質彙總通訊狀態。 */
export function aggregateStatus(items: readonly QualityCount[]): LinkStatus {
  const good = items.reduce((sum, item) => sum + item.good, 0);
  const lost = items.reduce((sum, item) => sum + item.lost, 0);
  if (good === 0 && lost === 0) return 'noData';
  if (lost === 0) return 'online';
  return good === 0 ? 'offline' : 'partial';
}

export function formatSerial({
  baudRate,
  parity,
  stopBits,
}: {
  baudRate: number;
  parity: Parity;
  stopBits: number;
}) {
  return `${baudRate} 8${parityCodes[parity]}${stopBits}`;
}

/** 將合法草稿轉為連線；呼叫前須先通過驗證。 */
export function toConnection(
  draft: ConnectionDraft,
  id: string,
  devices: readonly AttachedDevice[] = [],
): ModbusConnection {
  const base = {
    id,
    devices,
    timeoutMs: Number(draft.timeoutMs),
    retries: Number(draft.retries),
    roundPauseMs: Number(draft.roundPauseMs),
    retryAfterSeconds: Number(draft.retryAfterSeconds),
    requestPauseMs: Number(draft.requestPauseMs),
  };
  return draft.transport === 'tcp'
    ? {
        ...base,
        transport: 'tcp',
        host: draft.host.trim(),
        port: Number(draft.port),
      }
    : {
        ...base,
        transport: 'rtu',
        serialPort: draft.serialPort.trim().toUpperCase(),
        baudRate: Number(draft.baudRate),
        dataBits: 8,
        parity: draft.parity as Parity,
        stopBits: draft.stopBits === '2' ? 2 : 1,
      };
}

export function toDraft(connection?: ModbusConnection): ConnectionDraft {
  const empty: ConnectionDraft = {
    transport: 'tcp',
    host: '',
    port: '502',
    serialPort: '',
    baudRate: '9600',
    parity: 'none',
    stopBits: '1',
    timeoutMs: String(defaultTimeoutMs),
    retries: String(defaultRetries),
    roundPauseMs: String(networkRoundPauseMs),
    retryAfterSeconds: String(defaultRetryAfterSeconds),
    requestPauseMs: String(defaultRequestPauseMs),
  };
  if (!connection) return empty;
  const timing = {
    timeoutMs: String(connection.timeoutMs ?? defaultTimeoutMs),
    retries: String(connection.retries ?? defaultRetries),
    roundPauseMs: String(
      connection.roundPauseMs ?? defaultRoundPauseMs(connection.transport),
    ),
    retryAfterSeconds: String(
      connection.retryAfterSeconds ?? defaultRetryAfterSeconds,
    ),
    requestPauseMs: String(connection.requestPauseMs ?? defaultRequestPauseMs),
  };
  return connection.transport === 'tcp'
    ? {
        ...empty,
        ...timing,
        host: connection.host,
        port: String(connection.port),
      }
    : {
        ...empty,
        ...timing,
        transport: 'rtu',
        serialPort: connection.serialPort,
        baudRate: String(connection.baudRate),
        parity: connection.parity,
        stopBits: String(connection.stopBits),
      };
}
