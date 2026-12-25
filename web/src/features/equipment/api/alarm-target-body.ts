import type { AlarmTarget, Equipment } from '../model/equipment';

/** 伺服器的跳轉目標換成前端格式；不使用頁面的子系統 pageId 在伺服器是空值。 */
export function alarmTargetOf(value: unknown): AlarmTarget | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { kind, subsystemId, pageId } = value as Record<string, unknown>;
  if (kind === 'locate') return { kind };
  return {
    kind: 'page',
    subsystemId: String(subsystemId),
    pageId: typeof pageId === 'string' ? pageId : '',
  };
}

export const alarmTargetBody = (target: AlarmTarget | undefined) => {
  if (!target) return null;
  if (target.kind === 'locate')
    return { kind: target.kind, subsystemId: null, pageId: null };
  return { ...target, pageId: target.pageId || null };
};

export const alarmCamerasOf = (value: unknown): Equipment['alarmCameras'] =>
  typeof value === 'object' && value !== null
    ? (value as Equipment['alarmCameras'])
    : undefined;

export const alarmCamerasBody = (cameras: Equipment['alarmCameras']) =>
  cameras
    ? { include: cameras.include ?? [], exclude: cameras.exclude ?? [] }
    : null;
