import { Link } from 'react-router';
import { useState } from 'react';
import {
  type Equipment,
  canPin,
  indexById,
  isPinned,
  placedOn,
  pointsOf,
  useEquipmentData,
} from '@/features/equipment';
import { DevicePlan } from '../DevicePlan';
import { GraphicBoard } from '../GraphicBoard';
import { PinnedCards } from '../PinnedCards';
import { useMonitoredDevices } from '@/features/graphics/hooks/use-monitored-devices';
import { equipmentLegend } from '@/features/graphics/model/subsystems/equipment-legend';
import {
  placeDevices,
  spreadPosition,
  type GraphicViewProps,
} from '@/features/graphics/model/subsystems/graphic-view';
import { pointMarker } from '@/features/graphics/model/subsystems/point-marker';

const pointsLink = <Link to="/engineering?step=points">設備與點位</Link>;

/** 各子系統共用的圖控：設備取自「設備與點位」，選擇顯示在旁的設備固定列於側邊。 */
export function EquipmentGraphic({
  subsystem,
  floor,
  image,
  notice,
  editing,
  positions,
  onMove,
  markerBaseSize,
  showLabels,
  equipmentDisplay,
  onDisplayChange,
  editor,
  controlSummary,
}: GraphicViewProps) {
  const data = useEquipmentData();
  const [highlighted, setHighlighted] = useState<string>();
  const here = { subsystemId: subsystem.id, pageId: floor.id };
  const equipment = data.equipment.filter((item) => placedOn(item, here));
  const placedPoints = data.points.filter((point) => placedOn(point, here));
  const monitored = useMonitoredDevices(data, {
    shown: [
      ...equipment.flatMap(({ id }) => pointsOf(data.points, id)),
      ...placedPoints,
    ],
    controlSummary,
    preview: editing,
  });
  const display = new Map(
    equipmentDisplay?.map((item) => [item.equipmentId, item]),
  );
  const deviceOf = (item: Equipment) => ({
    ...monitored.deviceOf(item),
    showMarkerName: display.get(item.id)?.showMarkerName,
  });
  // 另外放上本頁的單一點位
  const pointOwners = new Map<string, Equipment>();
  const pointMarkers = placedPoints.flatMap((point) => {
    const owner = indexById(data.equipment).get(point.equipmentId);
    const marker = owner && pointMarker(deviceOf(owner), point.id);
    if (!owner || !marker) return [];
    pointOwners.set(marker.id, owner);
    return marker;
  });
  const devices = [...equipment.map(deviceOf), ...pointMarkers].map(
    (device, index) => ({
      ...device,
      ...spreadPosition(index),
      // 對講機警報時自動展開，只列警報點位
      alarmOnly: !editing && subsystem.id === 'intercom',
      ...(editing && { controls: undefined }),
    }),
  );
  const pinnedIds = new Set(
    equipment
      .filter((item) =>
        isPinned({
          ...item,
          pinned: display.get(item.id)?.showBesidePlan ?? item.pinned,
        }),
      )
      .map(({ id }) => id),
  );
  const pinned = devices.filter(({ id }) => pinnedIds.has(id));

  return (
    <GraphicBoard
      legend={equipmentLegend(equipment, devices)}
      toolbar={
        equipment.length === 0 ? (
          <span>
            本頁尚無{subsystem.name}設備，請
            {editing ? <>到{pointsLink}</> : '由工程人員在「設備與點位」'}
            新增。
          </span>
        ) : (
          editing && <span>設備與點位內容可到{pointsLink}調整。</span>
        )
      }
      side={
        (editing || pinned.length > 0) && (
          <>
            {editing && editor}
            <PinnedCards
              devices={pinned}
              onHighlight={setHighlighted}
              onAcknowledge={monitored.acknowledge}
            />
          </>
        )
      }
    >
      {monitored.controlNotice}
      <DevicePlan
        image={image}
        notice={notice}
        devices={placeDevices(
          // 沒有平面圖時旁邊已顯示的設備不重複列出
          image ? devices : devices.filter(({ id }) => !pinnedIds.has(id)),
          positions,
        )}
        highlightedId={highlighted}
        onAcknowledge={monitored.acknowledge}
        onMove={onMove}
        markerBaseSize={markerBaseSize}
        showLabels={showLabels}
        renderCardFooter={
          editing && onDisplayChange
            ? ({ id }) => {
                const item =
                  pointOwners.get(id) ??
                  equipment.find((entry) => entry.id === id);
                if (!item || item.subsystemId !== subsystem.id) return null;
                const value = display.get(item.id) ?? {
                  equipmentId: item.id,
                  showMarkerName: showLabels,
                  showBesidePlan: isPinned(item),
                };
                const option = (
                  key: 'showMarkerName' | 'showBesidePlan',
                  label: string,
                ) => (
                  <label>
                    <input
                      type="checkbox"
                      aria-label={item.name + ' ' + label}
                      checked={value[key]}
                      onChange={(event) =>
                        onDisplayChange({
                          ...value,
                          [key]: event.target.checked,
                        })
                      }
                    />
                    {label}
                  </label>
                );
                return (
                  <fieldset className="graphic-options__row graphic-card-options">
                    <legend>設備顯示設定</legend>
                    {option('showMarkerName', '在標記下方顯示設備名稱')}
                    {canPin(item) && option('showBesidePlan', '顯示在平面圖旁')}
                  </fieldset>
                );
              }
            : undefined
        }
        scope={floor.id}
      />
    </GraphicBoard>
  );
}
