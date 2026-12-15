import {
  resolveTarget,
  targetHref,
  type AlarmTarget,
} from '@/features/io/alarm-target';
import type {
  Equipment,
  IoData,
  IoPoint,
  PagePlacement,
} from '@/features/io/io';
import { siteInfo } from '@/features/io/point-shared';
import { useState } from 'react';
import { locationOf } from '@/features/alarm-location/alarm-location';
import { CameraPickerDialog } from '@/features/alarm-location/CameraPickerDialog';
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
        <AlarmCameraSummary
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

/** 設備的警報位置畫面列出的攝影機：一行摘要，按下後以彈出視窗選擇（推薦照得到的）。 */
function AlarmCameraSummary({
  equipment,
  data,
  onChange,
}: {
  equipment: Equipment;
  data: IoData;
  onChange: (next: IoData) => void;
}) {
  const [picking, setPicking] = useState(false);
  const place = locationOf(equipment, data);
  const names = place?.listed.map(({ name }) => name) ?? [];
  return (
    <div className="alarm-cameras">
      <span>
        警報位置的攝影機：
        {place?.cameras.length
          ? names.join('、') || '未選擇'
          : '此頁尚未設定攝影機'}
      </span>
      <button type="button" onClick={() => setPicking(true)}>
        選擇攝影機…
      </button>
      {picking && (
        <CameraPickerDialog
          equipment={equipment}
          data={data}
          onChange={onChange}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
