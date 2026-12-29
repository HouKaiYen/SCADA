import type { FloorDevice } from '@/shared/floor-plan';
import { ControlErrorNotice } from '../components/device-controls/ControlErrorNotice';
import { DeviceControls } from '../components/device-controls/DeviceControls';
import type { ControlPermission } from '../model/control-permission';
import type { Equipment, EquipmentData, Point } from '../model/equipment';
import { pointsOf } from '../model/equipment-index';
import type { PointLinks } from '../model/point-links';
import { siteInfo } from '../model/point-shared';
import type { Simulation } from '../model/simulation';
import { deviceReadings } from '../api/device-readings';
import { deviceAppearance, floorPointOf } from '../model/floor-points';
import { useDeviceCommands } from './use-device-commands';

export { codeIcon, codeLook } from '../model/code-look';

/**
 * 依「設備與點位」的設定組成監控卡片的內容。點位顯示實際讀值，沒有讀值時顯示「無讀值」與原因；
 * 控制操作只改變畫面，正式版經設備控制入口送出。
 */
export function useEquipmentDevice({
  equipment,
  ...options
}: DeviceOptions & { equipment: Equipment }): FloorDevice {
  const { deviceOf, controlNotice } = useEquipmentDevices(options);
  const device = deviceOf(equipment);
  return {
    ...device,
    controls: device.controls && (
      <>
        {controlNotice}
        {device.controls}
      </>
    ),
  };
}

type DeviceOptions = {
  data: EquipmentData;
  /** 沒有權限的控制不顯示，可控制點位改以讀值呈現 */
  permission: ControlPermission;
  /** 點位總表的模擬值；設備與點位頁不提供模擬 */
  sim?: Simulation;
  /** 監控畫面：切換警報開關前確認，確認後送出命令並顯示伺服器的開關狀態 */
  armingControl?: boolean;
  /** 預覽：只在畫面上切換警報開關 */
  onArm?: (pointId: string, armed: boolean) => void;
  /** 開關送出指令 */
  onSwitch?: (point: Point, on: boolean) => void;
  /** 控制點位與警報開關旁的控制摘要，由使用端提供 */
  controlSummary: PointLinks['controlSummary'];
};

/** 同頁的多台設備共用一份操作狀態，圖面與側邊的同一台設備保持一致。 */
const noSimulation: Simulation = {};

export function useEquipmentDevices({
  data,
  permission,
  sim = noSimulation,
  armingControl,
  onArm,
  onSwitch,
  controlSummary,
}: DeviceOptions) {
  const site = siteInfo();
  const readings = deviceReadings(data, sim);
  const commands = useDeviceCommands(readings, onSwitch);

  /** onlyPointId：只列出這個點位與它的控制（點位總表的單點卡片）；實際值仍可取自同設備的其他點位 */
  function deviceOf(equipment: Equipment, onlyPointId?: string): FloorDevice {
    const points = pointsOf(data.points, equipment.id);
    const shown = onlyPointId
      ? points.filter(({ id }) => id === onlyPointId)
      : points;
    const runPoint = points.find((item) => item.id === equipment.runPointId);
    const controlPoints = shown.filter(({ writable }) => writable);
    // 具備警報開關的點位：開關顯示在卡片控制區，以點位名稱標示
    const armingPoints = shown.filter(
      (point) => point.alarm.enabled && point.alarm.armingSwitch,
    );
    const appearance = deviceAppearance(equipment, runPoint, readings);

    return {
      id: equipment.id,
      code: `${site.subsystemName(equipment.subsystemId)}｜${site.pageName(equipment.pageId)}`,
      label: equipment.name,
      kind: appearance.kind,
      iconState: appearance.iconState,
      x: 50,
      y: 50,
      points: shown
        .filter(({ writable }) => !writable)
        .map((point) => floorPointOf(point, data, readings, runPoint?.id)),
      offlineControls: controlPoints.filter(
        (point) => readings.isOffline(point) && !readings.isDisabled(point),
      ).length,
      cardRows: equipment.cardRows,
      primaryPointId: runPoint?.id,
      iconSource: 'device',
      // 沒有警報開關的設備為 undefined
      disarmed: armingPoints.length
        ? armingPoints.every((point) => !readings.armedOf(point))
        : undefined,
      controls:
        controlPoints.length || armingPoints.length ? (
          <DeviceControls
            equipment={equipment}
            armingPoints={armingPoints}
            controlPoints={controlPoints}
            canControl={(point) => permission.point(equipment, point)}
            canArm={permission.arming(equipment)}
            armingControl={armingControl}
            onArm={onArm}
            controlSummary={controlSummary}
            context={{ data, points, readings, commands }}
          />
        ) : undefined,
    };
  }

  return {
    deviceOf,
    /** 控制失敗的提示，整頁放一次；操作後卡片可能已收起，所以不放在卡片裡 */
    controlNotice: <ControlErrorNotice commands={commands} />,
    isOffline: readings.isOffline,
    isDisabled: readings.isDisabled,
    isArmed: readings.armedOf,
    isSwitchedOn: commands.isSwitchedOn,
    sendSwitch: commands.sendSwitch,
  };
}
