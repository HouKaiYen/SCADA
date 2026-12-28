import {
  type Area,
  type RegisterFormat,
  isBacnetArea,
  isBitArea,
  wordsOf,
  type Address,
} from '@/features/communication';
import type { MeterItemKey, MeterKind } from '@/features/equipment';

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

export const defaultModbusPort = 502;

export const defaultBacnetPort = 47808;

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

export const inRange = (value: number, min: number, max: number) =>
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
