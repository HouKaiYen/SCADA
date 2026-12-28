import {
  type DeviceTemplate,
  defaultBacnetPort,
  defaultModbusPort,
  inRange,
  parseLoops,
  type TemplatePoint,
  loopOffset,
  pointPlaces,
} from './device-template';
import {
  type ModbusConnection,
  isBacnet,
  formatRef,
} from '@/features/communication';
import { type EquipmentData, pointsOnAddress } from '@/features/equipment';
import { hasPages } from '@/features/subsystems';

/** 匯入的一列：一台實體設備（一個站號或一個 BACnet 設備）。 */
export type ImportRow = {
  readonly line: number;
  readonly template: DeviceTemplate;
  /** IP；Modbus RTU 為序列埠，例如 COM3 */
  readonly host: string;
  readonly port: number;
  readonly unitId?: number;
  readonly loops: readonly number[];
  /** 設備名稱，{n} 代換為迴路編號 */
  readonly name: string;
  /** 頁面名稱；空白為子系統的第一個頁面 */
  readonly floor: string;
  /** 新模組的名稱；省略時為「型號 #站號」 */
  readonly moduleName?: string;
};

export const moduleNameOf = (row: ImportRow) =>
  row.moduleName ?? `${row.template.name} #${row.unitId}`;

/** 選了設定檔後預填的設備名稱。 */
export const defaultEquipmentName = (template: DeviceTemplate) =>
  template.loops > 1 ? `${template.name}-L{n}` : template.name;

const isSerial = (host: string) => /^COM[1-9]\d*$/i.test(host);

const isIpv4 = (host: string) =>
  /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host) &&
  host.split('.').every((part) => Number(part) <= 255);

/** 匯入一台設備的輸入欄位（表單文字）。 */
export type ImportFields = {
  /** 選取的設備設定檔；尚未選擇為 undefined */
  readonly template?: DeviceTemplate;
  readonly host: string;
  readonly port: string;
  readonly unitId: string;
  readonly loops: string;
  readonly name: string;
  readonly floor: string;
};

/** 檢查一台設備的欄位；問題全部列出。 */
export function toImportRow(
  line: number,
  fields: ImportFields,
): { row: ImportRow } | { problems: string[] } {
  const { template, name, floor } = fields;
  const hostCell = fields.host.trim();
  const portCell = fields.port.trim();
  const unitCell = fields.unitId.trim();
  const found: string[] = [];
  if (!template) found.push('請選擇設備設定檔');
  const serial = isSerial(hostCell);
  const host = serial ? hostCell.toUpperCase() : hostCell;
  if (host === '') found.push('IP 或序列埠不可空白');
  else if (!serial && !isIpv4(host)) found.push(`IP「${host}」格式不正確`);
  else if (serial && template?.protocol === 'bacnet')
    found.push('BACnet 型號須填 IP');
  const bacnet = template?.protocol === 'bacnet';
  const port =
    portCell === '' || serial
      ? bacnet
        ? defaultBacnetPort
        : defaultModbusPort
      : Number(portCell);
  if (!serial && portCell !== '' && !inRange(port, 1, 65535))
    found.push('連接埠須為 1–65535');
  let unitId: number | undefined;
  if (template?.protocol === 'modbus') {
    const [min, max] = serial ? [1, 247] : [0, 255];
    if (unitCell === '') found.push('Modbus 型號須填 Unit ID');
    else if (!inRange(Number(unitCell), min, max))
      found.push(`Unit ID 須為 ${min}–${max}`);
    else unitId = Number(unitCell);
  }
  const loops = template ? parseLoops(fields.loops, template.loops) : [];
  if (template && !loops)
    found.push(
      `迴路須為 1–${template.loops} 的編號，例如 1-${template.loops} 或 1,3`,
    );
  if (name.trim() === '') found.push('設備名稱不可空白');
  if (found.length || !template || !loops) return { problems: found };
  return {
    row: {
      line,
      template,
      host,
      port,
      unitId,
      loops,
      name: name.trim(),
      floor: floor.trim(),
    },
  };
}

export type ImportSite = {
  readonly isEnabled: (subsystemId: string) => boolean;
  readonly subsystemName: (id: string) => string;
  readonly homePagesOf: (
    subsystemId: string,
  ) => readonly { readonly id: string; readonly name: string }[];
};

export type ConnectionTarget =
  | { readonly kind: 'existing'; readonly id: string }
  | { readonly kind: 'new'; readonly host: string; readonly port: number };

type ModuleTarget =
  | { readonly kind: 'existing'; readonly id: string }
  | { readonly kind: 'new'; readonly unitId?: number };

export type PlannedPoint = {
  readonly template: TemplatePoint;
  /** 此迴路的協定位址 */
  readonly offset: number;
};

export type PlannedEquipment = {
  readonly loop: number;
  readonly name: string;
  readonly points: readonly PlannedPoint[];
};

/** 一列匯入的結果預覽；有問題時整批不匯入。 */
export type ImportPlan = {
  readonly row: ImportRow;
  readonly pageId: string;
  /** Modbus 的連線；BACnet 不需連線 */
  readonly connection?: ConnectionTarget;
  readonly module: ModuleTarget;
  readonly equipment: readonly PlannedEquipment[];
  readonly problems: readonly string[];
};

const loopName = (row: ImportRow, loop: number) =>
  row.name.includes('{n}')
    ? row.name.replaceAll('{n}', String(loop))
    : row.loops.length > 1
      ? `${row.name}-${loop}`
      : row.name;

/** 設備放在哪一頁；子系統未啟用或沒有頁面時列出原因。 */
export function equipmentPage(
  template: DeviceTemplate,
  wanted: string,
  site: ImportSite,
) {
  const paged = hasPages(template.subsystemId);
  const pages = paged ? site.homePagesOf(template.subsystemId) : [];
  const page =
    wanted === ''
      ? pages[0]
      : pages.find((item) => item.name === wanted || item.id === wanted);
  const subsystem = site.subsystemName(template.subsystemId);
  const problems: string[] = [];
  if (!site.isEnabled(template.subsystemId))
    problems.push(`「${subsystem}」子系統尚未啟用，請先在「子系統及頁面」啟用`);
  else if (paged && pages.length === 0)
    problems.push(`「${subsystem}」子系統尚未配置頁面`);
  else if (paged && !page)
    problems.push(`頁面「${wanted}」不在「${subsystem}」子系統的頁面中`);
  return { page, problems };
}

/** 比對既有連線、模組與位址，展開每個迴路並列出問題。 */
export function planDeviceImport(
  rows: readonly ImportRow[],
  connections: readonly ModbusConnection[],
  data: EquipmentData,
  site: ImportSite,
): ImportPlan[] {
  const claimed = new Map<string, number>();
  return rows.map((row) => {
    const { template } = row;
    const { page: floor, problems } = equipmentPage(template, row.floor, site);

    let connection: ConnectionTarget | undefined;
    let module: ModuleTarget;
    let moduleKey: string;
    if (template.protocol === 'bacnet') {
      const existing = data.modules.find(
        (item) =>
          isBacnet(item) && item.host === row.host && item.port === row.port,
      );
      module = existing
        ? { kind: 'existing', id: existing.id }
        : { kind: 'new' };
      moduleKey = `bacnet|${row.host}|${row.port}`;
    } else {
      const serial = isSerial(row.host);
      const found = connections.find((item) =>
        item.transport === 'rtu'
          ? serial && item.serialPort === row.host
          : !serial && item.host === row.host && item.port === row.port,
      );
      if (serial && !found)
        problems.push(`序列埠 ${row.host} 尚未建立，請先新增 RTU 匯流排`);
      connection = found
        ? { kind: 'existing', id: found.id }
        : { kind: 'new', host: row.host, port: row.port };
      const existing = found
        ? data.modules.find(
            (item) =>
              !isBacnet(item) &&
              item.connectionId === found.id &&
              item.unitId === row.unitId,
          )
        : undefined;
      module = existing
        ? { kind: 'existing', id: existing.id }
        : { kind: 'new', unitId: row.unitId };
      moduleKey = `modbus|${row.host}|${serial ? '' : row.port}|${row.unitId}`;
    }

    const equipment = row.loops.map((loop) => ({
      loop,
      name: loopName(row, loop),
      points: template.points.map((point) => ({
        template: point,
        offset: loopOffset(template, point, loop),
      })),
    }));

    for (const item of equipment) {
      const key = `${moduleKey}|${item.loop}`;
      const earlier = claimed.get(key);
      if (earlier !== undefined)
        problems.push(`迴路 ${item.loop} 與第 ${earlier} 列重複`);
      else claimed.set(key, row.line);
      if (module.kind !== 'existing') continue;
      const conflict = usedConflict(data, module.id, item.points);
      if (conflict) problems.push(`迴路 ${item.loop} 的 ${conflict}`);
    }
    return {
      row,
      pageId: floor?.id ?? '',
      connection,
      module,
      equipment,
      problems,
    };
  });
}

/** 既有模組上已被點位使用的第一個位址，回傳說明文字。 */
function usedConflict(
  data: EquipmentData,
  moduleId: string,
  points: readonly PlannedPoint[],
) {
  for (const { template, offset } of points)
    for (const place of pointPlaces(template)) {
      const address = data.addresses.find(
        (item) =>
          item.moduleId === moduleId &&
          item.area === place.area &&
          item.offset === place.offset + offset - template.offset,
      );
      if (!address) continue;
      const [user] = pointsOnAddress(address.id, data);
      if (!user) continue;
      const owner = data.equipment.find((item) => item.id === user.equipmentId);
      return `${formatRef(address.area, address.offset)} 已被「${owner?.name ?? ''}」的「${user.pointName}」使用`;
    }
  return undefined;
}
