import { api, send, ServerError } from '@/shared/api';
import type {
  EquipmentDisplay,
  MarkerPositions,
} from '../model/subsystems/graphic-view';

type Client = typeof api;

/** 一個頁面保存的版面：設備位置（百分比）與燈具（交由照明功能解讀）。 */
export type PageLayout = {
  /** 儲存時帶回伺服器，已被他人更新時被拒絕（409）；尚未儲存過為 0 */
  readonly version: number;
  readonly positions: MarkerPositions;
  readonly lights: readonly unknown[];
};

/** 子系統的標記設定，套用到該子系統所有頁面。 */
export type GraphicSettings = {
  readonly revision: number;
  readonly markerBaseSize: number;
  readonly showLabels: boolean;
  readonly equipmentDisplay: readonly EquipmentDisplay[];
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

export const emptyLayout: PageLayout = {
  version: 0,
  positions: {},
  lights: [],
};

function toLayout(body: unknown): PageLayout {
  const data = record(body);
  if (typeof data.version !== 'number') throw new ServerError(500);
  const positions: Record<string, { x: number; y: number }> = {};
  for (const item of Array.isArray(data.positions) ? data.positions : []) {
    const { equipmentId, x, y } = record(item);
    positions[String(equipmentId)] = { x: Number(x), y: Number(y) };
  }
  return {
    version: data.version,
    positions,
    lights: Array.isArray(data.lights) ? data.lights : [],
  };
}

function toSettings(body: unknown): GraphicSettings {
  const data = record(body);
  if (typeof data.revision !== 'number') throw new ServerError(500);
  return {
    revision: data.revision,
    markerBaseSize: Number(data.markerSize),
    showLabels: data.showLabels === true,
    equipmentDisplay: Array.isArray(data.equipmentDisplay)
      ? data.equipmentDisplay.map((item: unknown) => {
          const { equipmentId, showMarkerName, showBesidePlan } = record(item);
          if (
            typeof equipmentId !== 'string' ||
            typeof showMarkerName !== 'boolean' ||
            typeof showBesidePlan !== 'boolean'
          )
            throw new ServerError(500);
          return { equipmentId, showMarkerName, showBesidePlan };
        })
      : [],
  };
}

export async function loadPageLayout(
  subsystemId: string,
  pageId: string,
  signal?: AbortSignal,
  client: Client = api,
) {
  return toLayout(
    await send(
      client.GET('/api/subsystem-graphics/{subsystemId}/pages/{pageId}', {
        params: { path: { subsystemId, pageId } },
        signal,
      }),
    ),
  );
}

export async function loadGraphicSettings(
  subsystemId: string,
  signal?: AbortSignal,
  client: Client = api,
) {
  return toSettings(
    await send(
      client.GET('/api/subsystem-graphics/{subsystemId}/settings', {
        params: { path: { subsystemId } },
        signal,
      }),
    ),
  );
}

/** 儲存整頁版面（位置與燈具一起送），回傳新的版本。 */
export async function savePageLayout(
  subsystemId: string,
  pageId: string,
  layout: PageLayout,
  client: Client = api,
): Promise<PageLayout> {
  const body = {
    version: layout.version,
    positions: Object.entries(layout.positions).map(([equipmentId, point]) => ({
      equipmentId,
      x: point.x,
      y: point.y,
    })),
    lights: layout.lights,
  };
  const saved = toLayout(
    await send(
      client.PUT('/api/subsystem-graphics/{subsystemId}/pages/{pageId}', {
        params: { path: { subsystemId, pageId } },
        body: body as never,
      }),
    ),
  );
  return saved;
}

export async function saveGraphicSettings(
  subsystemId: string,
  settings: GraphicSettings,
  client: Client = api,
): Promise<GraphicSettings> {
  return toSettings(
    await send(
      client.PUT('/api/subsystem-graphics/{subsystemId}/settings', {
        params: { path: { subsystemId } },
        body: {
          revision: settings.revision,
          markerSize: settings.markerBaseSize,
          showLabels: settings.showLabels,
          ...(settings.equipmentDisplay.length > 0 && {
            equipmentDisplay: [...settings.equipmentDisplay],
          }),
        },
      }),
    ),
  );
}
