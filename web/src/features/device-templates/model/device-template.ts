import {
  defaultRetries,
  defaultTimeoutMs,
  type ModbusConnection,
  isBacnetArea,
  canWrite,
  formatRef,
  isBacnet,
  isBitArea,
  wordsOf,
  type Area,
  type Address,
  type AddressSource,
  type RegisterFormat,
} from '@/features/communication';
import {
  bacnetDecode,
  defaultEquipmentIcon,
  defaultNumber,
  newPoint,
  pointsOnAddress,
  type Decoding,
  type Equipment,
  type EquipmentData,
  type Point,
  type MeterItemKey,
  type MeterKind,
  energySubsystem,
} from '@/features/equipment';
import { hasPages } from '@/features/subsystems';

/** 型號範本的一個點位；位址為第 1 迴路的協定位址（BACnet 為物件編號）。 */
export type TemplatePoint = {
  readonly name: string;
  readonly area: Area;
  readonly offset: number;
  /** 暫存器的資料型別；未設定為 uint16 */
  readonly format?: RegisterFormat;
  readonly lowWordFirst?: boolean;
  readonly decimals?: number;
  readonly unit: string;
  /** 能源管理的表：此點位代表的量測項目 */
  readonly meterItem?: MeterItemKey;
  /** 可控制；僅可寫入的區段或物件有效 */
  readonly writable?: boolean;
};

/** 型號範本：一種常用設備的點位表、迴路規則與讀取區塊大小。 */
export type DeviceTemplate = {
  readonly id: string;
  readonly name: string;
  readonly protocol: 'modbus' | 'bacnet';
  readonly subsystemId: string;
  /** 能源管理子系統的表類型 */
  readonly meterKind?: MeterKind;
  /** 最多迴路數（多迴路電表、空調閘道的室內機數） */
  readonly loops: number;
  /** 相鄰迴路的位址間距（BACnet 為物件編號間距） */
  readonly loopStride: number;
  /** 一次最多讀取的暫存器數（Modbus 上限 125） */
  readonly registerBlock: number;
  /** 一次最多讀取的線圈或接點數（Modbus 上限 2000） */
  readonly coilBlock: number;
  readonly points: readonly TemplatePoint[];
};

export const maxRegisterBlock = 125;
export const maxCoilBlock = 2000;
const maxLoops = 64;
const maxModbusAddress = 65535;
const maxBacnetInstance = 4194302;
const defaultModbusPort = 502;
const defaultBacnetPort = 47808;

const maxAddressOf = (template: DeviceTemplate) =>
  template.protocol === 'bacnet' ? maxBacnetInstance : maxModbusAddress;

/** 點位使用的位址數：32、64 位元暫存器跨多個位址。 */
export const pointWords = (point: TemplatePoint) =>
  isBacnetArea(point.area) || isBitArea(point.area)
    ? 1
    : wordsOf(point.format ?? 'uint16');

/** 範本的設定問題，一次全部列出。 */
export function templateProblems(template: DeviceTemplate): string[] {
  const problems: string[] = [];
  if (template.name.trim() === '') problems.push('型號名稱不可空白');
  if (template.protocol === 'modbus') {
    if (!inRange(template.registerBlock, 1, maxRegisterBlock))
      problems.push(`暫存器區塊須為 1–${maxRegisterBlock}`);
    if (!inRange(template.coilBlock, 1, maxCoilBlock))
      problems.push(`線圈區塊須為 1–${maxCoilBlock}`);
  }
  if (!inRange(template.loops, 1, maxLoops))
    problems.push(`迴路數須為 1–${maxLoops}`);
  if (template.points.length === 0) problems.push('至少需要一個點位');
  const max = maxAddressOf(template);
  template.points.forEach((point, index) => {
    if (point.name.trim() === '')
      problems.push(`第 ${index + 1} 點名稱不可空白`);
    if (!inRange(point.offset, 0, max))
      problems.push(`第 ${index + 1} 點的位址須為 0–${max}`);
    template.points.slice(0, index).forEach((other, before) => {
      if (overlaps(point, other))
        problems.push(`第 ${index + 1} 點與第 ${before + 1} 點位址重疊`);
    });
  });
  const span = loopSpan(template);
  if (template.loops > 1 && template.loopStride < span)
    problems.push(
      `迴路間距 ${template.loopStride} 小於每迴路使用的位址範圍 ${span}，迴路位址會重疊`,
    );
  outer: for (let loop = 1; loop <= Math.min(template.loops, maxLoops); loop++)
    for (const [index, point] of template.points.entries()) {
      const end = loopOffset(template, point, loop) + pointWords(point) - 1;
      if (end > max) {
        problems.push(`第 ${loop} 迴路起，第 ${index + 1} 點的位址超出 ${max}`);
        break outer;
      }
    }
  return problems;
}

const inRange = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

function overlaps(a: TemplatePoint, b: TemplatePoint) {
  if (a.area !== b.area) return false;
  return (
    a.offset < b.offset + pointWords(b) && b.offset < a.offset + pointWords(a)
  );
}

/** 每迴路使用的位址範圍：各區段起訖跨距的最大值。 */
function loopSpan(template: DeviceTemplate) {
  const spans = new Map<Area, [number, number]>();
  for (const point of template.points) {
    const end = point.offset + pointWords(point) - 1;
    const [from, to] = spans.get(point.area) ?? [point.offset, end];
    spans.set(point.area, [Math.min(from, point.offset), Math.max(to, end)]);
  }
  return Math.max(0, ...[...spans.values()].map(([from, to]) => to - from + 1));
}

const loopOffset = (
  template: DeviceTemplate,
  point: TemplatePoint,
  loop: number,
) => point.offset + (loop - 1) * template.loopStride;

/** 解析迴路：空白為全部，例如「1-8」「1,3,5」；超出範圍或格式錯誤回傳 undefined。 */
export function parseLoops(text: string, loops: number): number[] | undefined {
  const value = text.trim();
  if (value === '')
    return Array.from({ length: loops }, (_, index) => index + 1);
  const result = new Set<number>();
  for (const part of value.split(/[,，、\s]+/)) {
    const match = /^(\d+)(?:\s*[-–~]\s*(\d+))?$/.exec(part);
    if (!match) return undefined;
    const from = Number(match[1]);
    const to = Number(match[2] ?? match[1]);
    if (from < 1 || to > loops || to < from) return undefined;
    for (let loop = from; loop <= to; loop++) result.add(loop);
  }
  return [...result].sort((a, b) => a - b);
}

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
};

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
  if (name.trim() === '') found.push('名稱不可空白');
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

type ConnectionTarget =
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
    const problems: string[] = [];
    const paged = hasPages(template.subsystemId);
    const pages = paged ? site.homePagesOf(template.subsystemId) : [];
    const floor =
      row.floor === ''
        ? pages[0]
        : pages.find(
            (item) => item.name === row.floor || item.id === row.floor,
          );
    const subsystem = site.subsystemName(template.subsystemId);
    if (!site.isEnabled(template.subsystemId))
      problems.push(
        `「${subsystem}」子系統尚未啟用，請先在「子系統及頁面」啟用`,
      );
    else if (paged && pages.length === 0)
      problems.push(`「${subsystem}」子系統尚未配置頁面`);
    else if (paged && !floor)
      problems.push(`頁面「${row.floor}」不在「${subsystem}」子系統的頁面中`);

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
    for (let word = 0; word < pointWords(template); word++) {
      const address = data.addresses.find(
        (item) =>
          item.moduleId === moduleId &&
          item.area === template.area &&
          item.offset === offset + word,
      );
      if (!address) continue;
      const [user] = pointsOnAddress(address.id, data);
      if (!user) continue;
      const owner = data.equipment.find((item) => item.id === user.equipmentId);
      return `${formatRef(address.area, address.offset)} 已被「${owner?.name ?? ''}」的「${user.pointName}」使用`;
    }
  return undefined;
}

function templateDecode(point: TemplatePoint): Decoding {
  if (isBacnetArea(point.area)) {
    const decode = bacnetDecode(point.area);
    return decode.kind === 'analog' && point.decimals !== undefined
      ? { ...decode, decimals: point.decimals }
      : decode;
  }
  if (isBitArea(point.area)) return { kind: 'bit' };
  return {
    ...defaultNumber,
    format: point.format ?? 'uint16',
    lowWordFirst: point.lowWordFirst ?? false,
    decimals: point.decimals ?? 0,
  };
}

export type ImportResult = {
  readonly connections: ModbusConnection[];
  readonly data: EquipmentData;
  readonly summary: {
    readonly connections: number;
    readonly modules: number;
    readonly equipment: number;
    readonly points: number;
  };
};

/** 依預覽建立連線、模組、位址、設備與點位；呼叫前所有列須沒有問題。 */
export function applyDeviceImport(
  plans: readonly ImportPlan[],
  connections: readonly ModbusConnection[],
  data: EquipmentData,
  createId: () => string,
): ImportResult {
  const nextConnections = [...connections];
  const modules: AddressSource[] = [...data.modules];
  const addresses: Address[] = [...data.addresses];
  const equipmentList: Equipment[] = [...data.equipment];
  const points: Point[] = [...data.points];
  const created = new Map<string, string>();
  const summary = { connections: 0, modules: 0, equipment: 0, points: 0 };

  const connectionId = (target: ConnectionTarget) => {
    if (target.kind === 'existing') return target.id;
    const key = `${target.host}|${target.port}`;
    const known = created.get(key);
    if (known) return known;
    const id = createId();
    nextConnections.push({
      id,
      transport: 'tcp',
      host: target.host,
      port: target.port,
      devices: [],
      timeoutMs: defaultTimeoutMs,
      retries: defaultRetries,
    });
    created.set(key, id);
    summary.connections++;
    return id;
  };

  const moduleId = (plan: ImportPlan) => {
    if (plan.module.kind === 'existing') return plan.module.id;
    const { row } = plan;
    const parent = plan.connection && connectionId(plan.connection);
    const key = parent
      ? `module|${parent}|${row.unitId}`
      : `bacnet|${row.host}|${row.port}`;
    const known = created.get(key);
    if (known) return known;
    const id = createId();
    modules.push(
      parent === undefined
        ? {
            id,
            protocol: 'bacnetIp',
            name: `${row.template.name} ${row.host}`,
            host: row.host,
            port: row.port,
            online: true,
          }
        : {
            id,
            connectionId: parent,
            name: `${row.template.name} #${row.unitId}`,
            unitId: row.unitId ?? 1,
            online: true,
          },
    );
    created.set(key, id);
    summary.modules++;
    return id;
  };

  const addressId = (
    module: string,
    area: Area,
    offset: number,
    note: string,
  ) => {
    const existing = addresses.find(
      (item) =>
        item.moduleId === module &&
        item.area === area &&
        item.offset === offset,
    );
    if (existing) return existing;
    const address = { id: createId(), moduleId: module, area, offset, note };
    addresses.push(address);
    return address;
  };

  for (const plan of plans) {
    const module = moduleId(plan);
    const { template } = plan.row;
    for (const item of plan.equipment) {
      const equipment: Equipment = {
        id: createId(),
        name: item.name,
        subsystemId: template.subsystemId,
        pageId: plan.pageId,
        icon:
          template.meterKind === 'water'
            ? 'waterMeter'
            : defaultEquipmentIcon(template.subsystemId),
        ...(template.subsystemId === energySubsystem && {
          meter: { kind: template.meterKind ?? 'electric', moduleId: module },
        }),
      };
      equipmentList.push(equipment);
      summary.equipment++;
      for (const { template: point, offset } of item.points) {
        const note = `${item.name} ${point.name}`;
        const start = addressId(module, point.area, offset, note);
        for (let word = 1; word < pointWords(point); word++)
          addressId(module, point.area, offset + word, '');
        points.push({
          ...newPoint(start, equipment.id, templateDecode(point)),
          id: createId(),
          pointName: point.name,
          unit: point.unit,
          writable: point.writable === true && canWrite(point.area),
          ...(point.meterItem && { meterItem: point.meterItem }),
        });
        summary.points++;
      }
    }
  }
  return {
    connections: nextConnections,
    data: { modules, addresses, equipment: equipmentList, points },
    summary,
  };
}

/** 每輪讀取次數：連續位址依區塊大小合併為一次請求（batch），與逐點讀取（single）比較。 */
export function readRequests(
  addresses: readonly Pick<Address, 'area' | 'offset'>[],
  template: Pick<DeviceTemplate, 'registerBlock' | 'coilBlock'>,
): { batch: number; single: number } {
  const byArea = new Map<Area, Set<number>>();
  for (const { area, offset } of addresses)
    byArea.set(area, (byArea.get(area) ?? new Set()).add(offset));
  let batch = 0;
  let single = 0;
  for (const [area, set] of byArea) {
    const offsets = [...set].sort((a, b) => a - b);
    single += offsets.length;
    if (isBacnetArea(area)) {
      batch += offsets.length;
      continue;
    }
    const block = isBitArea(area) ? template.coilBlock : template.registerBlock;
    let start = Number.NaN;
    let previous = Number.NaN;
    for (const offset of offsets) {
      if (offset !== previous + 1 || offset - start + 1 > block) {
        batch++;
        start = offset;
      }
      previous = offset;
    }
  }
  return { batch, single };
}

/** 範本展開指定迴路後使用的全部位址，含 32 位元點位的第二個位址。 */
export function templateAddresses(
  template: DeviceTemplate,
  loops: readonly number[] = Array.from(
    { length: template.loops },
    (_, index) => index + 1,
  ),
): Pick<Address, 'area' | 'offset'>[] {
  return loops.flatMap((loop) =>
    template.points.flatMap((point) =>
      Array.from({ length: pointWords(point) }, (_, word) => ({
        area: point.area,
        offset: loopOffset(template, point, loop) + word,
      })),
    ),
  );
}
