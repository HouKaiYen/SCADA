import {
  resolveTarget,
  targetHref,
  type AlarmTarget,
} from '../io/alarm-target';
import type { Equipment, IoData, IoPoint, PagePlacement } from '../io/io';
import { siteInfo } from '../io/point-shared';
import { locationOf } from '../alarm-location/alarm-location';
import { toggleCamera } from '../surveillance/camera-coverage';
import { equipmentAppears } from './board-pages';

/** 頁面名稱，例如「消防｜3F」；點位總表另外註明。 */
const pageNameOf =
  (site: ReturnType<typeof siteInfo>) =>
  ({ subsystemId, pageId }: PagePlacement) => {
    // siteInfo 的頁面清單不含點位總表
    const board = site.floors.every(({ id }) => id !== pageId);
    return `${site.subsystemName(subsystemId)}｜${site.floorName(pageId)}${board ? '（點位總表）' : ''}`;
  };

/** 目標的顯示名稱，與「警報跳到」選單一致。 */
export const targetName = (target: AlarmTarget) =>
  target.kind === 'locate'
    ? '警報位置與攝影機'
    : pageNameOf(siteInfo())(target);

const keyOf = (target?: AlarmTarget) =>
  !target
    ? ''
    : target.kind === 'locate'
      ? 'locate'
      : `${target.subsystemId}/${target.pageId}`;

/**
 * 「警報跳到」選單：設備或點位共用。只列出設備實際出現的頁面與警報位置畫面，
 * 並顯示實際會跳到的頁面與預覽連結（另開分頁，不離開目前的設定）。
 */
export function AlarmTargetField({
  equipment,
  point,
  data,
  onChange,
}: {
  equipment: Equipment;
  /** 有值時設定點位，否則設定設備 */
  point?: IoPoint;
  data: IoData;
  onChange: (next: IoData) => void;
}) {
  const appears = equipmentAppears(equipment, data);
  const pageName = pageNameOf(siteInfo());
  const describe = targetName;
  const current = point ? point.alarmTarget : equipment.alarmTarget;
  const resolved = resolveTarget(point ?? {}, equipment, appears);
  const inherited = resolveTarget({}, equipment, appears);
  const href = targetHref(
    resolved,
    point ? { pointId: point.id } : { equipmentId: equipment.id },
  );

  function choose(key: string) {
    const target: AlarmTarget | undefined =
      key === ''
        ? undefined
        : key === 'locate'
          ? { kind: 'locate' }
          : {
              kind: 'page',
              subsystemId: key.slice(0, key.indexOf('/')),
              pageId: key.slice(key.indexOf('/') + 1),
            };
    onChange(
      point
        ? {
            ...data,
            points: data.points.map((item) =>
              item.id === point.id ? { ...item, alarmTarget: target } : item,
            ),
          }
        : {
            ...data,
            equipment: data.equipment.map((item) =>
              item.id === equipment.id
                ? { ...item, alarmTarget: target }
                : item,
            ),
          },
    );
  }

  return (
    <div className="alarm-target">
      <label>
        {point ? '此點位警報跳到' : '設備警報跳到'}
        <select
          value={keyOf(current)}
          onChange={(event) => choose(event.currentTarget.value)}
        >
          <option value="">
            {point
              ? `沿用設備（${describe(inherited)}）`
              : `所在頁面（${pageName({ subsystemId: equipment.subsystemId, pageId: equipment.floorId })}）`}
          </option>
          {/* 設備層級的預設就是所在頁面，不重複列出 */}
          {appears.slice(point ? 0 : 1).map((page) => (
            <option
              key={keyOf({ kind: 'page', ...page })}
              value={keyOf({ kind: 'page', ...page })}
            >
              {pageName(page)}
            </option>
          ))}
          <option value="locate">警報位置與攝影機</option>
        </select>
      </label>
      {!point && (
        <AlarmCameraChecks
          equipment={equipment}
          data={data}
          onChange={onChange}
        />
      )}
      <p className="hint">
        會跳到：<strong>{describe(resolved)}</strong>{' '}
        <a href={href} target="_blank" rel="noreferrer">
          預覽
        </a>
      </p>
    </div>
  );
}

/** 設備的警報位置畫面要列出哪些攝影機：預設為自動判斷照得到的，可加入或排除。 */
function AlarmCameraChecks({
  equipment,
  data,
  onChange,
}: {
  equipment: Equipment;
  data: IoData;
  onChange: (next: IoData) => void;
}) {
  const place = locationOf(equipment, data);
  if (!place?.cameras.length) return null;
  const listed = new Set(place.listed.map(({ id }) => id));
  return (
    <details className="alarm-cameras">
      <summary>
        警報位置的攝影機（{listed.size}／{place.cameras.length}）
      </summary>
      {place.cameras.map((camera) => {
        const auto = place.autoIds.has(camera.id);
        return (
          <label key={camera.id}>
            <input
              type="checkbox"
              checked={listed.has(camera.id)}
              onChange={(event) => {
                const alarmCameras = toggleCamera(
                  equipment.alarmCameras ?? { include: [], exclude: [] },
                  camera.id,
                  auto,
                  event.currentTarget.checked,
                );
                onChange({
                  ...data,
                  equipment: data.equipment.map((item) =>
                    item.id === equipment.id ? { ...item, alarmCameras } : item,
                  ),
                });
              }}
            />
            {camera.name}
            {auto && <small>自動判斷</small>}
          </label>
        );
      })}
    </details>
  );
}
