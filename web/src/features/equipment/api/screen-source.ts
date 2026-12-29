import { alarmCamerasOf, alarmTargetOf } from './alarm-target-body';
import { api, send, ServerError } from '@/shared/api';
import type { CardRows, IconKind } from '@/shared/floor-plan';
import type { ArmingState } from '../model/arming';
import type { Equipment, Point } from '../model/equipment';
import { indexById } from '../model/equipment-index';
import type { PageSample } from '@/shared/realtime';
import type { ReadingChange } from './equipment-store';
import { comboCodeOf, fromPointBody } from './point-mapping';
import { lightingFromBody } from './lighting-mapping';

type Client = typeof api;

/** 監控畫面快照：一頁的設備與點位（沒有通訊位址）與各點位目前的讀值。 */
export type ScreenSnapshot = {
  readonly equipment: readonly Equipment[];
  readonly points: readonly Point[];
  /** 本頁另外放置的設備與單一點位 */
  readonly placedEquipmentIds: readonly string[];
  readonly placedPointIds: readonly string[];
  /** 可交還設備自動控制的點位 */
  readonly releasablePointIds: readonly string[];
  /** 點位讀值；訊號反向的數位點位已換回原始值，與設定畫面的讀值格式相同 */
  readonly readings: Readonly<Record<string, number | string>>;
  /** 讀值品質不是正常的點位 */
  readonly offline: readonly string[];
  /** 通訊已停用的點位（也列在離線中） */
  readonly disabled: readonly string[];
  /** 各點位讀值的版本，供即時推送判斷新舊 */
  readonly versions: Readonly<Record<string, string>>;
  /** 提供警報開關的點位的開關狀態 */
  readonly arming: Readonly<Record<string, ArmingState>>;
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function toArmingState(item: Record<string, unknown>): ArmingState {
  const next = item.next ? record(item.next) : undefined;
  return {
    armed: item.armed !== false,
    ...(typeof item.source === 'string' && {
      source: item.source as ArmingState['source'],
    }),
    ...(typeof item.changedAt === 'string' && { changedAt: item.changedAt }),
    ...(next && {
      next: { armed: next.armed === true, at: String(next.at) },
    }),
  };
}

/** 伺服器的讀值是邏輯值；畫面的數位點位讀值是原始值再依反向設定換算，所以反向的點位要先換回去。 */
function rawValue(point: Point, value: number) {
  const { decode } = point;
  // 組合點位的伺服器值是代碼數值，畫面以組合位元字串對照狀態
  if (decode.kind === 'bitCombo')
    return comboCodeOf(value, decode.otherAddressIds.length + 1);
  const inverted =
    (decode.kind === 'bit' || decode.kind === 'registerBit') && decode.invert;
  return inverted ? (value === 1 ? 0 : 1) : value;
}

/**
 * 未定義組合的組合位元：來源讀得到，只是沒有這個組合，畫面照樣顯示位元而非離線。
 * 來源品質不良時伺服器不給組合位元。
 */
const undefinedBits = (bits: unknown) =>
  typeof bits === 'string' ? bits : undefined;

export function toScreenSnapshot(body: unknown): ScreenSnapshot {
  const data = record(body);
  if (!Array.isArray(data.equipment)) throw new ServerError(500);
  const equipment: Equipment[] = [];
  const points: Point[] = [];
  for (const item of data.equipment.map(record)) {
    const id = String(item.id);
    const cardRows = list(item.cardRows).map((row) => list(row).map(String));
    equipment.push({
      id,
      name: String(item.name),
      subsystemId: String(item.subsystemId),
      pageId: typeof item.pageId === 'string' ? item.pageId : '',
      ...(typeof item.icon === 'string' && { icon: item.icon as IconKind }),
      ...(typeof item.runPointId === 'string' && {
        runPointId: item.runPointId,
      }),
      ...(cardRows.length > 0 && { cardRows: cardRows as CardRows }),
      ...(item.showBesidePlan === true && { pinned: true }),
      ...(alarmTargetOf(item.alarmTarget) && {
        alarmTarget: alarmTargetOf(item.alarmTarget),
      }),
      ...(alarmCamerasOf(item.alarmCameras) && {
        alarmCameras: alarmCamerasOf(item.alarmCameras),
      }),
      ...(lightingFromBody(item.lighting) && {
        lighting: lightingFromBody(item.lighting),
      }),
    });
    for (const point of list(item.points))
      points.push({ ...fromPointBody(point, id), addressId: '' });
  }

  const readings: Record<string, number | string> = {};
  const offline: string[] = [];
  const disabled: string[] = [];
  const versions: Record<string, string> = {};
  const byId = new Map(points.map((point) => [point.id, point]));
  for (const sample of list(data.samples).map(record)) {
    const point = byId.get(String(sample.pointId));
    if (!point) continue;
    const bits = undefinedBits(sample.bits);
    if (sample.quality !== 'good' && !bits) offline.push(point.id);
    if (sample.quality === 'disabled') disabled.push(point.id);
    if (bits) readings[point.id] = bits;
    else if (typeof sample.value === 'number')
      readings[point.id] = rawValue(point, sample.value);
    if (typeof sample.version === 'string') versions[point.id] = sample.version;
  }
  const arming = Object.fromEntries(
    list(data.arming)
      .map(record)
      .map((item) => [String(item.pointId), toArmingState(item)]),
  );
  return {
    equipment,
    points,
    placedEquipmentIds: list(data.placedEquipmentIds).map(String),
    placedPointIds: list(data.placedPointIds).map(String),
    releasablePointIds: list(data.releasablePointIds).map(String),
    readings,
    offline,
    disabled,
    versions,
    arming,
  };
}

/** 把即時推送的讀值換算成畫面使用的原始值（反向點位換回去）；不在畫面點位中的略過。 */
export function toReadingChanges(
  samples: readonly PageSample[],
  points: readonly Point[],
): ReadingChange[] {
  const byId = indexById(points);
  return samples.flatMap((sample) => {
    const point = byId.get(sample.pointId);
    if (!point) return [];
    const bits = undefinedBits(sample.bits);
    const online = sample.quality === 'good' || bits !== undefined;
    return [
      {
        pointId: point.id,
        value:
          bits ??
          (online && typeof sample.value === 'number'
            ? rawValue(point, sample.value)
            : undefined),
        online,
        ...(sample.quality === 'disabled' && { disabled: true }),
        version: sample.version,
      },
    ];
  });
}

/** 讀取子系統頁面的監控快照；沒有查看權限時為 ForbiddenError。 */
export const loadPageScreen = (
  subsystemId: string,
  pageId: string,
  signal?: AbortSignal,
) => loadScreen(`page:${subsystemId}:${pageId}`, signal);

/** 讀取一個畫面的監控快照（子系統頁面、電表頁或水表頁）。 */
export async function loadScreen(
  screen: string,
  signal?: AbortSignal,
  client: Client = api,
) {
  return toScreenSnapshot(
    await send(
      client.GET('/api/screens/{screen}/snapshot', {
        params: { path: { screen } },
        signal,
      }),
    ),
  );
}
