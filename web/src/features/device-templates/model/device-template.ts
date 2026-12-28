import {
  type Area,
  type RegisterFormat,
  isBacnetArea,
  isBitArea,
  wordsOf,
  type Address,
} from '@/features/communication';
import {
  bitRange,
  type MeterItemKey,
  type MeterKind,
} from '@/features/equipment';
import {
  comboIds,
  parsePlace,
  placeKey,
  sourceKeys,
  shiftsSource,
  type Place,
  type TemplatePointSettings,
} from './template-settings';

/** 型號範本的一個點位；位址為第 1 迴路的協定位址（BACnet 為物件編號）。 */
export type TemplatePoint = {
  readonly name: string;
  readonly area: Area;
  readonly offset: number;
  /** 暫存器的資料型別；未設定為 uint16 */
  readonly format?: RegisterFormat;
  /** 低字組在前（Word swap）；只用於 32、64 位元 */
  readonly lowWordFirst?: boolean;
  /** 位元組交換（Byte swap） */
  readonly swapBytes?: boolean;
  readonly decimals?: number;
  readonly unit: string;
  /** 能源管理的表：此點位代表的量測項目 */
  readonly meterItem?: MeterItemKey;
  /** 可控制；僅可寫入的區段或物件有效 */
  readonly writable?: boolean;
  /** 由現有設備帶入的其他設定；自己填寫的點位沒有 */
  readonly settings?: TemplatePointSettings;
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

export const maxLoops = 64;

const maxModbusAddress = 65535;

const maxBacnetInstance = 4194302;

export const defaultModbusPort = 502;

export const defaultBacnetPort = 47808;

const maxAddressOf = (template: DeviceTemplate) =>
  template.protocol === 'bacnet' ? maxBacnetInstance : maxModbusAddress;

/** 點位使用的位址數：32、64 位元暫存器跨多個位址。 */
export const pointWords = (point: TemplatePoint) =>
  isBacnetArea(point.area) ||
  isBitArea(point.area) ||
  (point.settings && point.settings.decode.kind !== 'number')
    ? 1
    : wordsOf(point.format ?? 'uint16');

const placesOf = (ids: readonly string[]) =>
  ids.flatMap((id) => parsePlace(id) ?? []);

/** 點位在第 1 迴路使用的位址：起始位址、其後的暫存器與組合的其他位元。 */
export const pointPlaces = (point: TemplatePoint): Place[] => [
  ...Array.from({ length: pointWords(point) }, (_, word) => ({
    area: point.area,
    offset: point.offset + word,
  })),
  ...(point.settings ? placesOf(comboIds(point.settings.decode)) : []),
];

/** 小數位與倍率的來源位址。 */
const sourcePlaces = ({ settings }: TemplatePoint, moving: boolean) => {
  const decode = settings?.decode;
  if (decode?.kind !== 'number') return [];
  return placesOf(
    sourceKeys.flatMap((key) => {
      const id = decode[key];
      return id && shiftsSource(settings?.sourcesPerLoop, key) === moving
        ? [id]
        : [];
    }),
  );
};

/** 隨迴路位移的位址。 */
const movingPlaces = (point: TemplatePoint) => [
  ...pointPlaces(point),
  ...sourcePlaces(point, true),
];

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
  if (
    template.loops > 1 &&
    template.loopStride < span &&
    loopsCollide(template)
  )
    problems.push(
      `迴路間距 ${template.loopStride} 小於每迴路使用的位址範圍 ${span}，迴路位址會重疊`,
    );
  outer: for (let loop = 1; loop <= Math.min(template.loops, maxLoops); loop++)
    for (const [index, point] of template.points.entries()) {
      const shift = (loop - 1) * template.loopStride;
      if (movingPlaces(point).some(({ offset }) => offset + shift > max)) {
        problems.push(`第 ${loop} 迴路起，第 ${index + 1} 點的位址超出 ${max}`);
        break outer;
      }
    }
  return problems;
}

export const inRange = (value: number, min: number, max: number) =>
  Number.isInteger(value) && value >= min && value <= max;

function overlaps(a: TemplatePoint, b: TemplatePoint) {
  const mine = a.settings && bitRange(a.settings.decode);
  const theirs = b.settings && bitRange(b.settings.decode);
  // 同一暫存器的不同位元
  if (mine && theirs && (mine[1] < theirs[0] || theirs[1] < mine[0]))
    return false;
  const others = pointPlaces(b);
  return pointPlaces(a).some((place) =>
    others.some(
      ({ area, offset }) => place.area === area && place.offset === offset,
    ),
  );
}

/** 不同迴路用到同一位址；交錯排列（例如運轉 1–8、故障 9–16）不算重疊。 */
function loopsCollide(template: DeviceTemplate) {
  const used = new Set<string>();
  for (let loop = 0; loop < Math.min(template.loops, maxLoops); loop++) {
    const shift = loop * template.loopStride;
    const keys = new Set(
      template.points
        .flatMap(pointPlaces)
        .map(({ area, offset }) => placeKey({ area, offset: offset + shift })),
    );
    for (const key of keys) {
      if (used.has(key)) return true;
      used.add(key);
    }
  }
  return false;
}

/** 每迴路使用的位址範圍：各區段起訖跨距的最大值。 */
export function loopSpan(template: Pick<DeviceTemplate, 'points'>) {
  const spans = new Map<Area, [number, number]>();
  for (const { area, offset } of template.points.flatMap(movingPlaces)) {
    const [from, to] = spans.get(area) ?? [offset, offset];
    spans.set(area, [Math.min(from, offset), Math.max(to, offset)]);
  }
  return Math.max(0, ...[...spans.values()].map(([from, to]) => to - from + 1));
}

export const loopOffset = (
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

/** 範本展開指定迴路後讀取的全部位址，含 32 位元點位的第二個位址與倍率來源。 */
export function templateAddresses(
  template: DeviceTemplate,
  loops: readonly number[] = Array.from(
    { length: template.loops },
    (_, index) => index + 1,
  ),
): Pick<Address, 'area' | 'offset'>[] {
  return loops.flatMap((loop) =>
    template.points.flatMap((point) => [
      ...movingPlaces(point).map(({ area, offset }) => ({
        area,
        offset: offset + (loop - 1) * template.loopStride,
      })),
      ...sourcePlaces(point, false),
    ]),
  );
}

/** 同一暫存器的多個位元、跨迴路共用的來源只需建立一次。 */
export function moduleAddresses(
  template: DeviceTemplate,
  loops: readonly number[],
) {
  const places = templateAddresses(template, loops);
  return [...new Map(places.map((place) => [placeKey(place), place])).values()];
}
