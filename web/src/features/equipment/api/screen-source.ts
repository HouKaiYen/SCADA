import { api, send, ServerError } from '@/shared/api';
import type { CardRows, IconKind } from '@/shared/floor-plan';
import type { Equipment, Point } from '../model/equipment';
import { fromPointBody, lightingFromBody } from './point-mapping';

type Client = typeof api;

/** 監控畫面快照：一頁的設備與點位（沒有通訊位址）與各點位目前的讀值。 */
export type ScreenSnapshot = {
  readonly equipment: readonly Equipment[];
  readonly points: readonly Point[];
  /** 點位讀值；訊號反向的數位點位已換回原始值，與設定畫面的讀值格式相同 */
  readonly readings: Readonly<Record<string, number | string>>;
  /** 讀值品質不是正常的點位 */
  readonly offline: readonly string[];
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** 伺服器的讀值是邏輯值；畫面的數位點位讀值是原始值再依反向設定換算，所以反向的點位要先換回去。 */
function rawValue(point: Point, value: number) {
  const { decode } = point;
  const inverted =
    (decode.kind === 'bit' || decode.kind === 'registerBit') && decode.invert;
  return inverted ? (value === 1 ? 0 : 1) : value;
}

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
      ...(item.firePanel === true && { firePanel: true }),
      ...(lightingFromBody(item.lighting) && {
        lighting: lightingFromBody(item.lighting),
      }),
    });
    for (const point of list(item.points))
      points.push({ ...fromPointBody(point, id), addressId: '' });
  }

  const readings: Record<string, number | string> = {};
  const offline: string[] = [];
  const byId = new Map(points.map((point) => [point.id, point]));
  for (const sample of list(data.samples).map(record)) {
    const point = byId.get(String(sample.pointId));
    if (!point) continue;
    if (sample.quality !== 'good') offline.push(point.id);
    if (typeof sample.value === 'number')
      readings[point.id] = rawValue(point, sample.value);
  }
  return { equipment, points, readings, offline };
}

/** 讀取子系統頁面的監控快照；沒有查看權限時為 ForbiddenError。 */
export async function loadPageScreen(
  subsystemId: string,
  pageId: string,
  client: Client = api,
) {
  return toScreenSnapshot(
    await send(
      client.GET('/api/screens/{screen}/snapshot', {
        params: { path: { screen: `page:${subsystemId}:${pageId}` } },
      }),
    ),
  );
}
