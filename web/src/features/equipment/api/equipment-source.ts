import { allMessages, api, send, ValidationError } from '@/shared/api';
import type { CardRows, IconKind } from '@/shared/floor-plan';
import type { Equipment, Point } from '../model/equipment';
import {
  fromPointBody,
  lightingFromBody,
  lightingToBody,
  toPointBody,
} from './point-mapping';

type Client = typeof api;

/** 伺服器保存的設備與點位，連同各設備目前的修訂號（儲存時帶回，被他人更新時伺服器拒絕）。 */
export type EquipmentState = {
  readonly equipment: readonly Equipment[];
  readonly points: readonly Point[];
  readonly revisions: Readonly<Record<string, number>>;
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** 讀取全部設備與各設備的點位。 */
export async function loadEquipmentState(
  client: Client = api,
): Promise<EquipmentState> {
  const summaries = list(await send(client.GET('/api/equipment'))).map(record);
  const equipment: Equipment[] = [];
  const points: Point[] = [];
  const revisions: Record<string, number> = {};
  const details = await Promise.all(
    summaries.map(async (summary) => ({
      summary,
      detail: record(
        await send(
          client.GET('/api/equipment/{id}/points', {
            params: { path: { id: String(summary.id) } },
          }),
        ),
      ),
    })),
  );
  for (const { summary, detail } of details) {
    const id = String(summary.id);
    revisions[id] = Number(detail.revision ?? summary.revision);
    const cardRows = list(detail.cardRows).map((row) => list(row).map(String));
    equipment.push({
      id,
      name: String(summary.name),
      subsystemId: String(summary.subsystemId),
      pageId: typeof summary.pageId === 'string' ? summary.pageId : '',
      ...(typeof summary.icon === 'string' && {
        icon: summary.icon as IconKind,
      }),
      ...(typeof detail.runPointId === 'string' && {
        runPointId: detail.runPointId,
      }),
      ...(cardRows.length > 0 && { cardRows }),
      ...(summary.showBesidePlan === true && { pinned: true }),
      ...(summary.firePanel === true && { firePanel: true }),
      ...(lightingFromBody(detail.lighting) && {
        lighting: lightingFromBody(detail.lighting),
      }),
    });
    for (const point of list(detail.points))
      points.push(fromPointBody(point, id));
  }
  return { equipment, points, revisions };
}

const equipmentBody = (equipment: Equipment) => ({
  name: equipment.name,
  subsystemId: equipment.subsystemId,
  pageId: equipment.pageId === '' ? null : equipment.pageId,
  icon: equipment.icon ?? null,
  showBesidePlan: equipment.pinned === true,
  firePanel: equipment.firePanel === true,
});

type Data = {
  readonly equipment: readonly Equipment[];
  readonly points: readonly Point[];
};

/** 設備的點位內容（含運轉點位與卡片排列）；後端不支援的點位丟出錯誤。 */
function pointsBody(equipment: Equipment, points: readonly Point[]) {
  const own = points.filter((point) => point.equipmentId === equipment.id);
  const bodies = own.map((point) => {
    const body = toPointBody(point);
    if (!body)
      throw new Error(
        `「${point.pointName}」使用伺服器尚不支援的解碼方式（BACnet 類比物件），無法儲存。`,
      );
    return body;
  });
  return {
    runPointId: equipment.runPointId ?? null,
    cardRows: (equipment.cardRows ?? ([] as CardRows)).map((row) => [...row]),
    lighting: lightingToBody(equipment.lighting),
    points: bodies,
  };
}

/**
 * 把畫面上修改前後的差異送到伺服器並立即生效：先刪除設備，再依序新增或修改設備與各設備的點位。
 * 設備資料與點位共用同一個修訂號，每一步以伺服器回覆的修訂號接續。
 */
export async function syncEquipment(
  before: Data,
  after: Data,
  revisions: Readonly<Record<string, number>>,
  client: Client = api,
) {
  const kept = new Set(after.equipment.map(({ id }) => id));
  for (const equipment of before.equipment)
    if (!kept.has(equipment.id))
      await send(
        client.DELETE('/api/equipment/{id}', {
          params: { path: { id: equipment.id } },
        }),
      );

  const old = new Map(before.equipment.map((item) => [item.id, item]));
  for (const equipment of after.equipment) {
    const previous = old.get(equipment.id);
    let revision = revisions[equipment.id] ?? 0;
    if (!previous) {
      await send(
        client.POST('/api/equipment', {
          body: { id: equipment.id, ...equipmentBody(equipment) } as never,
        }),
      );
      revision = 0;
    } else if (
      JSON.stringify(equipmentBody(previous)) !==
      JSON.stringify(equipmentBody(equipment))
    ) {
      const saved = record(
        await send(
          client.PUT('/api/equipment/{id}', {
            params: { path: { id: equipment.id } },
            body: { revision, ...equipmentBody(equipment) } as never,
          }),
        ),
      );
      revision = Number(saved.revision);
    }

    const next = pointsBody(equipment, after.points);
    const unchanged =
      previous &&
      JSON.stringify(pointsBody(previous, before.points)) ===
        JSON.stringify(next);
    if (unchanged || (!previous && next.points.length === 0)) continue;
    try {
      await send(
        client.PUT('/api/equipment/{id}/points', {
          params: { path: { id: equipment.id } },
          body: { revision, ...next } as never,
        }),
      );
    } catch (error) {
      if (error instanceof ValidationError)
        throw new PointsRejectedError(
          pointProblems(
            error,
            equipment.id,
            after.points
              .filter((item) => item.equipmentId === equipment.id)
              .map((item) => item.id),
          ),
        );
      throw error;
    }
  }
}

/** 伺服器拒絕的一項點位問題：指到哪台設備、哪個點位（整體問題沒有點位）與欄位。 */
export type PointProblem = {
  readonly equipmentId: string;
  readonly pointId?: string;
  readonly field?: string;
  readonly message: string;
};

/** 設備的點位被伺服器以驗證錯誤拒絕；`problems` 已對應回畫面上的點位。 */
export class PointsRejectedError extends Error {
  constructor(readonly problems: readonly PointProblem[]) {
    super(problems.map((item) => item.message).join('；'));
    this.name = 'PointsRejectedError';
  }
}

/** 伺服器的位置 `points[2].addressId` 的 2 是送出的點位順序，依同一順序換回點位識別碼。 */
function pointProblems(
  error: ValidationError,
  equipmentId: string,
  pointIds: readonly string[],
): PointProblem[] {
  return allMessages(error).map(({ path, message }) => {
    const match = /^points\[(\d+)\](?:\.(.+))?$/.exec(path);
    const pointId = match ? pointIds[Number(match[1])] : undefined;
    const field = match ? match[2] : path || undefined;
    return {
      equipmentId,
      ...(pointId !== undefined && { pointId }),
      ...(field !== undefined && { field }),
      message,
    };
  });
}
