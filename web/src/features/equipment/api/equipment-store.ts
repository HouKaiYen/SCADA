import { onIdentityReset } from '@/shared/api';
import { loadCommunicationData } from '@/features/communication';
import type { ArmingState } from '../model/arming';
import type { EquipmentData, Point } from '../model/equipment';
import { indexById } from '../model/equipment-index';
import { currentEquipmentState } from './equipment-snapshot';
import { stageEquipmentSync } from './equipment-sync';
import { clearLegacyColorTemp, withLegacyColorTemp } from './legacy-color-temp';

/**
 * 設備與點位：伺服器保存的內容（`EquipmentGate` 載入後同步讀取），
 * 連同已載入的通訊模組與位址。
 */
export function loadEquipmentData(): EquipmentData {
  const { equipment, points } = currentEquipmentState();
  return {
    ...loadCommunicationData(),
    ...withLegacyColorTemp({ equipment: [...equipment], points: [...points] }),
  };
}

/**
 * 修改立即生效：設備與點位先暫存，該項修改完成（離開欄位、選定、按下按鈕）時送到伺服器。
 * 連線、模組與位址由通訊頁以 `syncModbus`、`syncBacnet` 送出，需先於引用它們的點位。
 */
export function saveEquipmentData({ equipment, points }: EquipmentData) {
  clearLegacyColorTemp();
  stageEquipmentSync({ equipment, points });
}

/**
 * 點位目前的讀值（以點位識別碼為鍵），由監控畫面快照寫入；畫面同步讀取。
 */
export const liveReadings: Record<string, number | string> = {};

/** 讀值品質不是正常的點位（通訊中斷、無法判定、尚無資料、未啟用），畫面顯示離線。 */
export const offlinePoints: Record<string, true> = {};

/** 通訊連線或模組被停用的點位（同時也在離線點位中），畫面顯示已停用而非離線。 */
export const disabledPoints: Record<string, true> = {};

/**
 * 點位是否在線上：有通訊模組資料時（工程人員）看模組的連線，沒有時（操作員）看讀值品質；
 * 兩者任一不正常都視為離線。
 */
export function pointOnline(point: Point, data: EquipmentData) {
  if (offlinePoints[point.id]) return false;
  if (data.modules.length === 0) return true;
  const address = indexById(data.addresses).get(point.addressId);
  return (
    (address && indexById(data.modules).get(address.moduleId))?.online ?? false
  );
}

/** 各警報開關目前的伺服器狀態，由監控畫面快照寫入。 */
export const armingStates: Record<string, ArmingState> = {};

/** 以快照的開關狀態取代目前的狀態。 */
export function applyArming(states: Readonly<Record<string, ArmingState>>) {
  for (const key of Object.keys(armingStates)) delete armingStates[key];
  Object.assign(armingStates, states);
}

/** 手動切換成功後立即反映；下次快照以伺服器內容覆蓋。 */
export function noteArmingSwitched(pointId: string, armed: boolean) {
  armingStates[pointId] = {
    ...armingStates[pointId],
    armed,
    source: 'manual',
    changedAt: new Date().toISOString(),
  };
}

/** 可交還設備自動控制的點位（BACnet），由監控畫面快照寫入。 */
export const releasablePoints = new Set<string>();

export function applyReleasable(pointIds: readonly string[]) {
  releasablePoints.clear();
  for (const id of pointIds) releasablePoints.add(id);
}

/** 以快照的讀值取代目前的讀值。 */
export function applyReadings(
  readings: Readonly<Record<string, number | string>>,
  offline: readonly string[],
  versions: Readonly<Record<string, string>> = {},
  disabled: readonly string[] = [],
) {
  for (const key of Object.keys(liveReadings)) delete liveReadings[key];
  Object.assign(liveReadings, readings);
  for (const key of Object.keys(offlinePoints)) delete offlinePoints[key];
  for (const id of offline) offlinePoints[id] = true;
  for (const key of Object.keys(disabledPoints)) delete disabledPoints[key];
  for (const id of disabled) disabledPoints[id] = true;
  readingVersions.clear();
  for (const [id, version] of Object.entries(versions))
    readingVersions.set(id, version);
}

/** 一頁快照中的點位與它們的讀值、開關狀態。 */
type SnapshotReadings = {
  readonly points: readonly Point[];
  readonly readings: Readonly<Record<string, number | string>>;
  readonly offline: readonly string[];
  readonly disabled: readonly string[];
  readonly versions: Readonly<Record<string, string>>;
  readonly arming: Readonly<Record<string, ArmingState>>;
  readonly releasablePointIds: readonly string[];
};

const setOrDelete = <T>(
  table: Record<string, T>,
  key: string,
  value: T | undefined,
) => {
  if (value === undefined) delete table[key];
  else table[key] = value;
};

/**
 * 以快照更新它所含點位的讀值與開關狀態，其他點位不動。
 * `keepNewer` 為 true 時保留版本比快照新的讀值（快照讀取後才收到的推送）。
 */
export function updateReadings(snapshot: SnapshotReadings, keepNewer: boolean) {
  const offline = new Set(snapshot.offline);
  const disabled = new Set(snapshot.disabled);
  const releasable = new Set(snapshot.releasablePointIds);
  for (const { id } of snapshot.points) {
    setOrDelete(armingStates, id, snapshot.arming[id]);
    if (releasable.has(id)) releasablePoints.add(id);
    else releasablePoints.delete(id);

    const version = snapshot.versions[id];
    const current = readingVersions.get(id);
    if (keepNewer && version && current && version < current) continue;
    setOrDelete(liveReadings, id, snapshot.readings[id]);
    setOrDelete(offlinePoints, id, offline.has(id) || undefined);
    setOrDelete(disabledPoints, id, disabled.has(id) || undefined);
    if (version) readingVersions.set(id, version);
    else readingVersions.delete(id);
  }
}

/** 各點位目前讀值的版本（固定格式的 UTC 字串，可用字串順序比較），避免較舊的推送覆蓋較新的讀值。 */
const readingVersions = new Map<string, string>();

/** 點位目前讀值的版本；沒有讀值時為 undefined。 */
export const readingVersion = (pointId: string) => readingVersions.get(pointId);

/** 即時推送的一筆讀值，已換算成畫面使用的原始值；離線時沒有讀值。 */
export type ReadingChange = {
  readonly pointId: string;
  readonly value: number | string | undefined;
  readonly online: boolean;
  readonly disabled?: boolean;
  readonly version: string | null;
};

/** 套用即時推送的讀值，只採用版本較新的；有任何變更時回傳 true。 */
export function applyReadingChanges(changes: readonly ReadingChange[]) {
  let applied = false;
  for (const { pointId, value, online, disabled, version } of changes) {
    const current = readingVersions.get(pointId);
    if (version === null || (current !== undefined && version <= current))
      continue;
    readingVersions.set(pointId, version);
    if (value === undefined) delete liveReadings[pointId];
    else liveReadings[pointId] = value;
    if (online) delete offlinePoints[pointId];
    else offlinePoints[pointId] = true;
    if (disabled) disabledPoints[pointId] = true;
    else delete disabledPoints[pointId];
    applied = true;
  }
  return applied;
}

onIdentityReset(() => {
  applyReadings({}, []);
  applyArming({});
});
