import { Link } from 'react-router';
import { useState } from 'react';
import {
  placedOn,
  isFirePanel,
  loadEquipmentData,
  isPinned,
  useControlPermission,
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
import { useFloorState } from '@/features/graphics/hooks/use-floor-state';
import { pointMarker } from '@/features/graphics/model/subsystems/point-marker';
import {
  linkagePoints,
  linkedCommand,
  type HvacLinkage,
} from '@/features/graphics/model/subsystems/hvac-linkage';
import { HvacLinkageSection } from './HvacLinkageSection';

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
  editor,
  controlSummary,
}: GraphicViewProps) {
  const [data] = useState(loadEquipmentData);
  const permission = useControlPermission();
  const [highlighted, setHighlighted] = useState<string>();
  const [linkage, setLinkage] = useFloorState<HvacLinkage | undefined>(
    floor.id,
    undefined,
  );
  const monitored = useMonitoredDevices(data, {
    controlSummary,
    linkedPointId: linkage?.enabled ? linkage.targetId : undefined,
    preview: editing,
  });
  const here = { subsystemId: subsystem.id, pageId: floor.id };
  const equipment = data.equipment.filter(
    (item) =>
      placedOn(item, here) &&
      // 受信總機以警報群組放上點位總表
      !isFirePanel(item),
  );
  // 另外放上本頁的單一點位
  const pointMarkers = data.points
    .filter((point) => placedOn(point, here))
    .flatMap((point) => {
      const owner = data.equipment.find(({ id }) => id === point.equipmentId);
      return (owner && pointMarker(monitored.deviceOf(owner), point.id)) ?? [];
    });
  const devices = [
    ...equipment.map((item) => monitored.deviceOf(item)),
    ...pointMarkers,
  ].map((device, index) => ({
    ...device,
    ...spreadPosition(index),
    // 對講機警報時自動展開，只列警報點位
    alarmOnly: !editing && subsystem.id === 'intercom',
    ...(editing && { controls: undefined }),
  }));
  const pinnedIds = new Set(equipment.filter(isPinned).map(({ id }) => id));
  const pinned = devices.filter(({ id }) => pinnedIds.has(id));
  const { sources, targets } = linkagePoints(data, equipment, permission.point);
  const canLink =
    subsystem.id === 'hvac' && sources.length > 0 && targets.length > 0;

  function applyLinkage(next: HvacLinkage) {
    setLinkage(next);
    const target = targets.find(({ id }) => id === next.targetId);
    if (!next.enabled || !target) return;
    const readings = sources
      .filter(
        (point) => point.id in next.thresholds && !monitored.isOffline(point),
      )
      .map((point) => ({
        ...next.thresholds[point.id],
        value: Number(monitored.valueOf(point)),
      }));
    monitored.sendSwitch(
      target,
      linkedCommand(readings, monitored.isSwitchedOn(target)),
    );
  }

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
          editing && <span>設備與旁邊顯示的卡片在{pointsLink}設定。</span>
        )
      }
      side={
        editing
          ? editor
          : pinned.length > 0 && (
              <>
                <PinnedCards
                  devices={pinned}
                  onHighlight={setHighlighted}
                  onAcknowledge={monitored.acknowledge}
                />
                {canLink && (
                  <HvacLinkageSection
                    key={floor.id}
                    sources={sources}
                    targets={targets}
                    linkage={linkage}
                    nameOf={(point) =>
                      `${equipment.find(({ id }) => id === point.equipmentId)?.name ?? ''} ${point.pointName}`
                    }
                    onApply={applyLinkage}
                  />
                )}
              </>
            )
      }
    >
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
        scope={floor.id}
      />
    </GraphicBoard>
  );
}
