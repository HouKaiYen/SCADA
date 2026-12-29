/** 通訊狀態頁的四種狀態；「未知」代表伺服器尚無資料可判斷。 */
export type CommState = 'normal' | 'abnormal' | 'disabled' | 'unknown';

export const stateLabels: Record<CommState, string> = {
  normal: '正常',
  abnormal: '異常',
  disabled: '已停用',
  unknown: '狀態未知',
};

/** 伺服器回報的異常原因。 */
export type CommReason =
  | { readonly kind: 'connectionFailed' }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'deviceError' }
  | { readonly kind: 'modbusException'; readonly exceptionCode: number }
  | {
      readonly kind: 'partialFailure';
      readonly failedCount: number;
      readonly totalCount: number;
    };

export type ServerModule = {
  readonly id: string;
  readonly name: string;
  readonly unitId: number;
  readonly enabled: boolean;
  readonly state: CommState;
  readonly reason: CommReason | null;
  readonly since: string | null;
  readonly lastSuccessAt: string | null;
};

export type ServerConnection = {
  readonly id: string;
  readonly transport: 'tcp' | 'rtu';
  readonly host: string | null;
  readonly port: number | null;
  readonly serialPort: string | null;
  readonly enabled: boolean;
  readonly state: CommState;
  readonly reason: CommReason | null;
  readonly since: string | null;
  readonly lastSuccessAt: string | null;
  readonly abnormalModules: number;
  readonly modules: readonly ServerModule[];
};

export type ServerBacnetDevice = {
  readonly id: string;
  readonly name: string;
  readonly host: string;
  readonly port: number;
  readonly enabled: boolean;
  readonly state: CommState;
  readonly reason: CommReason | null;
  readonly since: string | null;
  readonly lastSuccessAt: string | null;
};

export type CommunicationStatus = {
  readonly connections: readonly ServerConnection[];
  readonly bacnetDevices: readonly ServerBacnetDevice[];
};

export type CommRow = {
  readonly id: string;
  readonly kind: 'tcp' | 'rtu' | 'bacnet' | 'module';
  readonly name: string;
  /** 補充說明，例如站號 */
  readonly detail: string;
  readonly state: CommState;
  /** 異常原因文字；非異常為 null */
  readonly reason: string | null;
  /** 本次異常開始時間（ISO）；非異常為 null */
  readonly since: string | null;
  /** 最近一次成功通訊時間（ISO）；尚無紀錄為 null */
  readonly lastSuccessAt: string | null;
  /** 所屬連線已停用，模組不能單獨恢復 */
  readonly lockedByParent: boolean;
  readonly modules: readonly CommRow[];
};

const kindNames = { tcp: 'Modbus TCP', rtu: 'Modbus RTU' };

/** Modbus 例外碼的說明；其他代碼只顯示碼。 */
const exceptionMeanings: Record<number, string> = {
  1: '不支援的功能碼',
  2: '位址不存在',
  3: '資料值不合法',
  4: '設備故障',
};

export function reasonText(reason: CommReason): string {
  switch (reason.kind) {
    case 'connectionFailed':
      return '連線失敗（無法連到設備）';
    case 'timeout':
      return '連線逾時（設備沒有回應）';
    case 'deviceError':
      return '設備回應錯誤';
    case 'modbusException': {
      const code = String(reason.exceptionCode).padStart(2, '0');
      const meaning = exceptionMeanings[reason.exceptionCode];
      return `Modbus 通信異常：例外碼 ${code}${meaning ? ` ${meaning}` : ''}`;
    }
    case 'partialFailure':
      return `部分點位異常 ${reason.failedCount}/${reason.totalCount}`;
  }
}

const states: readonly string[] = ['normal', 'abnormal', 'disabled', 'unknown'];

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown) => (typeof value === 'string' ? value : null);
const count = (value: unknown) => (typeof value === 'number' ? value : 0);
const stateOf = (value: unknown): CommState =>
  typeof value === 'string' && states.includes(value)
    ? (value as CommState)
    : 'unknown';

function reasonOf(value: unknown): CommReason | null {
  const item = record(value);
  switch (item.kind) {
    case 'connectionFailed':
    case 'timeout':
    case 'deviceError':
      return { kind: item.kind };
    case 'modbusException':
      return {
        kind: 'modbusException',
        exceptionCode: count(item.exceptionCode),
      };
    case 'partialFailure':
      return {
        kind: 'partialFailure',
        failedCount: count(item.failedCount),
        totalCount: count(item.totalCount),
      };
    default:
      return null;
  }
}

/** 伺服器的通訊狀態回應換成型別明確的資料；欄位缺漏時以未知與空值補上。 */
export function parseStatus(payload: unknown): CommunicationStatus {
  const body = record(payload);
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  const common = (item: Record<string, unknown>) => ({
    id: String(item.id),
    enabled: item.enabled !== false,
    state: stateOf(item.state),
    reason: reasonOf(item.reason),
    since: text(item.since),
    lastSuccessAt: text(item.lastSuccessAt),
  });
  return {
    connections: list(body.connections).map((entry) => {
      const item = record(entry);
      return {
        ...common(item),
        transport: item.transport === 'rtu' ? 'rtu' : 'tcp',
        host: text(item.host),
        port: typeof item.port === 'number' ? item.port : null,
        serialPort: text(item.serialPort),
        abnormalModules: count(item.abnormalModules),
        modules: list(item.modules).map((raw): ServerModule => {
          const module = record(raw);
          return {
            ...common(module),
            name: String(module.name ?? ''),
            unitId: count(module.unitId),
          };
        }),
      };
    }),
    bacnetDevices: list(body.bacnetDevices).map((entry) => {
      const item = record(entry);
      return {
        ...common(item),
        name: String(item.name ?? ''),
        host: String(item.host ?? ''),
        port: count(item.port),
      };
    }),
  };
}

const rank: Record<CommState, number> = {
  abnormal: 0,
  unknown: 1,
  normal: 2,
  disabled: 3,
};
const byRank = <T extends { state: CommState }>(items: T[]) =>
  [...items].sort((a, b) => rank[a.state] - rank[b.state]);

function moduleRow(module: ServerModule, parentDisabled: boolean): CommRow {
  const abnormal = module.state === 'abnormal';
  return {
    id: module.id,
    kind: 'module',
    name: module.name,
    detail: `站號 ${module.unitId}`,
    state: module.state,
    reason: abnormal && module.reason ? reasonText(module.reason) : null,
    since: abnormal ? module.since : null,
    lastSuccessAt: module.lastSuccessAt,
    lockedByParent: parentDisabled,
    modules: [],
  };
}

function connectionRow(connection: ServerConnection): CommRow {
  const abnormal = connection.state === 'abnormal';
  const name =
    connection.transport === 'tcp'
      ? `${connection.host}:${connection.port}`
      : (connection.serialPort ?? '');
  return {
    id: connection.id,
    kind: connection.transport,
    name,
    detail: kindNames[connection.transport],
    state: connection.state,
    reason: !abnormal
      ? null
      : connection.reason
        ? reasonText(connection.reason)
        : `${connection.abnormalModules} 個模組通訊異常`,
    since: abnormal ? connection.since : null,
    lastSuccessAt: connection.lastSuccessAt,
    lockedByParent: false,
    modules: byRank(
      connection.modules.map((module) =>
        moduleRow(module, !connection.enabled),
      ),
    ),
  };
}

function bacnetRow(device: ServerBacnetDevice): CommRow {
  const abnormal = device.state === 'abnormal';
  return {
    id: device.id,
    kind: 'bacnet',
    name: device.name,
    detail: `BACnet ${device.host}:${device.port}`,
    state: device.state,
    reason: abnormal && device.reason ? reasonText(device.reason) : null,
    since: abnormal ? device.since : null,
    lastSuccessAt: device.lastSuccessAt,
    lockedByParent: false,
    modules: [],
  };
}

/** 全部通訊設備：每條連線與其模組、獨立的 BACnet 設備；異常排最前。 */
export function buildRows(
  connections: readonly ServerConnection[],
  bacnet: readonly ServerBacnetDevice[],
): CommRow[] {
  return byRank([...connections.map(connectionRow), ...bacnet.map(bacnetRow)]);
}

export type CommSummary = Record<CommState, number>;

/** 連線與模組各算一項。 */
export function summarize(rows: readonly CommRow[]): CommSummary {
  const total: CommSummary = {
    normal: 0,
    abnormal: 0,
    disabled: 0,
    unknown: 0,
  };
  for (const row of rows) {
    total[row.state] += 1;
    for (const child of row.modules) total[child.state] += 1;
  }
  return total;
}

/** 工程人員與可執行控制的操作員可停用或恢復；唯讀只能看。 */
export function canToggleCommunication(
  session: { canEngineer: boolean; canControl: boolean } | null | undefined,
) {
  return session ? session.canEngineer || session.canControl : false;
}
