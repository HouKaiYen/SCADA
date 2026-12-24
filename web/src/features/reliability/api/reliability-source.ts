import { api, NotFoundError, send } from '@/shared/api';
import type {
  Accumulated,
  ReliabilityBinding,
  ReliabilityBindings,
  Signal,
} from '../model/reliability';

type Client = typeof api;

/** 設備的累計結果；需重新選擇點位時沒有時數。 */
export type ReliabilityResult = {
  readonly equipmentId: string;
  readonly accumulated?: Accumulated;
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown) =>
  Array.isArray(value) ? value.map(record) : [];

const signal = (pointId: unknown, value: unknown): Signal | undefined =>
  typeof pointId === 'string' && typeof value === 'number'
    ? { pointId, value: String(value) }
    : undefined;

export async function loadBindings(
  client: Client = api,
): Promise<ReliabilityBindings> {
  const body = list(await send(client.GET('/api/reliability/equipment')));
  return Object.fromEntries(
    body.map((item) => {
      const run = signal(item.operatingPointId, item.operatingValue);
      const overload = signal(item.faultPointId, item.faultValue);
      return [
        String(item.equipmentId),
        { ...(run && { run }), ...(overload && { overload }) },
      ];
    }),
  );
}

export async function loadResults(
  client: Client = api,
): Promise<ReliabilityResult[]> {
  const body = list(await send(client.GET('/api/reliability/reports')));
  return body.map((item) => ({
    equipmentId: String(item.equipmentId),
    accumulated: item.needsReselection
      ? undefined
      : {
          runMinutes: Number(item.operatingSeconds) / 60,
          overloadMinutes: Number(item.overloadSeconds) / 60,
          offlineMinutes: Number(item.offlineSeconds) / 60,
        },
  }));
}

export async function saveBinding(
  equipmentId: string,
  { run, overload }: Required<ReliabilityBinding>,
  client: Client = api,
): Promise<void> {
  await send(
    client.PUT('/api/reliability/equipment/{equipmentId}/binding', {
      params: { path: { equipmentId } },
      body: {
        operatingPointId: run.pointId,
        operatingValue: Number(run.value),
        faultPointId: overload.pointId,
        faultValue: Number(overload.value),
      },
    }),
  );
}

export async function removeBinding(
  equipmentId: string,
  client: Client = api,
): Promise<void> {
  try {
    await send(
      client.DELETE('/api/reliability/equipment/{equipmentId}/binding', {
        params: { path: { equipmentId } },
      }),
    );
  } catch (error) {
    // 別人已先移除
    if (!(error instanceof NotFoundError)) throw error;
  }
}
