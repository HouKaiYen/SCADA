import {
  alarmCamerasBody,
  alarmCamerasOf,
  alarmTargetBody,
  alarmTargetOf,
} from './alarm-target-body';
import {
  allMessages,
  api,
  ConflictError,
  send,
  ValidationError,
} from '@/shared/api';
import type { CardRows, IconKind } from '@/shared/floor-plan';
import type { Equipment, PagePlacement, Point } from '../model/equipment';
import { energySubsystem } from '../model/meter';
import { loadMeters, saveMeter, withMeters } from './meter-settings';
import { fromPointBody, toPointBody } from './point-mapping';
import { lightingFromBody, lightingToBody } from './lighting-mapping';

type Client = typeof api;

/** 伺服器保存的設備與點位，連同各設備目前的修訂號（儲存時帶回，被他人更新時伺服器拒絕）。 */
export type EquipmentState = {
  readonly equipment: readonly Equipment[];
  readonly points: readonly Point[];
  readonly revisions: Readonly<Record<string, number>>;
  /** 各電表設定的修訂號，與設備的修訂號分開 */
  readonly meterRevisions?: Readonly<Record<string, number>>;
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
/** 沒有另外放置時省略欄位 */
const placedAt = (value: unknown) =>
  list(value).length > 0 && { placements: list(value) as PagePlacement[] };

/** 設備的所在子系統與頁面；找不到設備時為 null，沒有所在頁面時 pageId 為空字串。 */
export async function loadEquipmentHome(
  id: string,
): Promise<PagePlacement | null> {
  const found = list(await send(api.GET('/api/equipment')))
    .map(record)
    .find((item) => item.id === id);
  return found
    ? {
        subsystemId: String(found.subsystemId),
        pageId: typeof found.pageId === 'string' ? found.pageId : '',
      }
    : null;
}

/** 讀取全部設備與各設備的點位。 */
export async function loadEquipmentState(
  client: Client = api,
): Promise<EquipmentState> {
  // 點位一次讀完全部設備，請求數不隨設備數增加
  const [summaries, details] = await Promise.all([
    send(client.GET('/api/equipment')).then((body) => list(body).map(record)),
    send(client.GET('/api/equipment/points')).then(
      (body) =>
        new Map(
          list(body)
            .map(record)
            .map((detail) => [String(detail.equipmentId), detail]),
        ),
    ),
  ]);
  const equipment: Equipment[] = [];
  const points: Point[] = [];
  const revisions: Record<string, number> = {};
  for (const summary of summaries) {
    const id = String(summary.id);
    // 兩次讀取之間才新增的設備還沒有點位
    const detail = details.get(id) ?? {};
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
      ...placedAt(summary.placements),
      ...(summary.showBesidePlan === true && { pinned: true }),
      ...(alarmTargetOf(summary.alarmTarget) && {
        alarmTarget: alarmTargetOf(summary.alarmTarget),
      }),
      ...(alarmCamerasOf(summary.alarmCameras) && {
        alarmCameras: alarmCamerasOf(summary.alarmCameras),
      }),
      ...(lightingFromBody(detail.lighting) && {
        lighting: lightingFromBody(detail.lighting),
      }),
    });
    for (const point of list(detail.points))
      points.push({
        ...fromPointBody(point, id),
        ...placedAt(record(point).placements),
      });
  }
  const state = { equipment, points, revisions };
  if (!equipment.some((item) => item.subsystemId === energySubsystem))
    return state;
  const meters = await loadMeters(client);
  return {
    ...withMeters(state, meters),
    meterRevisions: Object.fromEntries(
      meters.map((meter) => [meter.equipmentId, meter.revision]),
    ),
  };
}

const equipmentBody = (equipment: Equipment) => ({
  name: equipment.name,
  subsystemId: equipment.subsystemId,
  pageId: equipment.pageId === '' ? null : equipment.pageId,
  icon: equipment.icon ?? null,
  alarmTarget: alarmTargetBody(equipment.alarmTarget),
  alarmCameras: alarmCamerasBody(equipment.alarmCameras),
});

type Data = {
  readonly equipment: readonly Equipment[];
  readonly points: readonly Point[];
};

/** 設備的點位內容（含運轉點位與卡片排列）。 */
function pointsBody(equipment: Equipment, points: readonly Point[]) {
  const own = points.filter((point) => point.equipmentId === equipment.id);
  return {
    runPointId: equipment.runPointId ?? null,
    cardRows: (equipment.cardRows ?? ([] as CardRows)).map((row) => [...row]),
    lighting: lightingToBody(equipment.lighting),
    points: own.map(toPointBody),
  };
}

/**
 * 把畫面上修改前後的差異送到伺服器並立即生效：先刪除設備，再依序新增或修改設備與各設備的點位。
 * 設備資料與點位共用同一個修訂號，每一步以伺服器回覆的修訂號接續。
 */
export async function syncEquipment(
  before: Data & Pick<EquipmentState, 'meterRevisions'>,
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
          body: {
            id: equipment.id,
            showBesidePlan: equipment.pinned === true,
            ...equipmentBody(equipment),
          } as never,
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
    if (!unchanged && (previous || next.points.length > 0))
      await savePoints(equipment, next, revision, after.points, client);
    await saveMeter(equipment, after.points, before, client);
    // 出現頁面不改設備修訂號；新點位要先存在伺服器才能放置，所以最後送
    await savePlacements(
      equipment,
      previous,
      before.points,
      after.points,
      client,
    );
  }
}

async function savePoints(
  equipment: Equipment,
  next: ReturnType<typeof pointsBody>,
  revision: number,
  points: readonly Point[],
  client: Client,
) {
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
          points
            .filter((item) => item.equipmentId === equipment.id)
            .map((item) => item.id),
        ),
      );
    throw error;
  }
}

const changed = (
  before: readonly PagePlacement[] | undefined,
  after: readonly PagePlacement[] | undefined,
) => JSON.stringify(before ?? []) !== JSON.stringify(after ?? []);

/** 設備與其點位另外出現的平面圖頁，有變動的整份取代。 */
async function savePlacements(
  equipment: Equipment,
  previous: Equipment | undefined,
  before: readonly Point[],
  after: readonly Point[],
  client: Client,
) {
  const body = (placements: readonly PagePlacement[] | undefined) => ({
    placements: [...(placements ?? [])],
  });
  const old = new Map(before.map((item) => [item.id, item.placements]));
  try {
    if (changed(previous?.placements, equipment.placements))
      await send(
        client.PUT('/api/equipment/{id}/placements', {
          params: { path: { id: equipment.id } },
          body: body(equipment.placements),
        }),
      );
    for (const point of after)
      if (
        point.equipmentId === equipment.id &&
        changed(old.get(point.id), point.placements)
      )
        await send(
          client.PUT('/api/equipment/{id}/points/{pointId}/placements', {
            params: { path: { id: equipment.id, pointId: point.id } },
            body: body(point.placements),
          }),
        );
  } catch (error) {
    throw new PlacementsRejectedError(error);
  }
}

/** 出現頁面沒有存入：帶著伺服器的說明，畫面改回伺服器的內容。 */
export class PlacementsRejectedError extends Error {
  constructor(cause: unknown) {
    const holder =
      cause instanceof ConflictError && cause.code === 'lockedByOther'
        ? (cause.users as { user?: string } | undefined)?.user
        : undefined;
    super(
      holder
        ? `${holder} 正在編輯這台設備，出現的頁面沒有儲存`
        : allMessages(cause)
            .map(({ message }) => message)
            .join('；'),
    );
    this.name = 'PlacementsRejectedError';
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
