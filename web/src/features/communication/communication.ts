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
  readonly name: string;
  readonly devices: readonly AttachedDevice[];
};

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

export type BacnetEndpoint = QualityCount & {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  readonly port: number;
};

/** 表單欄位以字串保存，儲存前驗證並轉換。 */
export type ConnectionDraft = {
  name: string;
  transport: 'tcp' | 'rtu';
  host: string;
  port: string;
  serialPort: string;
  baudRate: string;
  parity: string;
  stopBits: string;
};

export type ConnectionErrors = Partial<Record<keyof ConnectionDraft, string>>;

export const baudRates = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];

const parityCodes: Record<Parity, string> = { none: 'N', even: 'E', odd: 'O' };

const isInteger = (value: string) => /^\d+$/.test(value.trim());

export function validateConnection(
  draft: ConnectionDraft,
  existing: readonly ModbusConnection[],
  original?: ModbusConnection,
): ConnectionErrors {
  const errors: ConnectionErrors = {};
  const others = existing.filter((item) => item.id !== original?.id);
  if (draft.name.trim() === '') errors.name = '盤名不可空白';
  if (original && original.transport !== draft.transport)
    errors.transport = '建立後不可變更通訊類型';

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
      errors.host = `${host}:${port} 已被「${duplicate.name}」使用`;
    return errors;
  }

  const serialPort = draft.serialPort.trim().toUpperCase();
  if (!/^COM[1-9]\d*$/.test(serialPort))
    errors.serialPort = '序列埠須為 COM1、COM2 這類格式';
  else {
    const duplicate = others.find(
      (item) => item.transport === 'rtu' && item.serialPort === serialPort,
    );
    if (duplicate)
      errors.serialPort = `${serialPort} 已被「${duplicate.name}」使用`;
  }
  if (!isInteger(draft.baudRate) || Number(draft.baudRate) <= 0)
    errors.baudRate = '鮑率須為正整數';
  if (!(draft.parity in parityCodes))
    errors.parity = '同位元須為 none、even 或 odd';
  if (draft.stopBits !== '1' && draft.stopBits !== '2')
    errors.stopBits = '停止位元須為 1 或 2';
  return errors;
}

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
  const base = { id, name: draft.name.trim(), devices };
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
    name: '',
    transport: 'tcp',
    host: '',
    port: '502',
    serialPort: '',
    baudRate: '9600',
    parity: 'none',
    stopBits: '1',
  };
  if (!connection) return empty;
  return connection.transport === 'tcp'
    ? {
        ...empty,
        name: connection.name,
        host: connection.host,
        port: String(connection.port),
      }
    : {
        ...empty,
        name: connection.name,
        transport: 'rtu',
        serialPort: connection.serialPort,
        baudRate: String(connection.baudRate),
        parity: connection.parity,
        stopBits: String(connection.stopBits),
      };
}
