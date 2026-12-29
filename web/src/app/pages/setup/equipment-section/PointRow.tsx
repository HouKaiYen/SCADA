import type { ReactNode } from 'react';
import { moduleSource, type ModbusConnection } from '@/features/communication';
import {
  accessSummary,
  alarmLevelOf,
  alarmSummary,
  decodeSummary,
  pointProblem,
  rangeLabel,
  rejectedText,
  useSyncStatus,
  type EquipmentData,
  type Point,
  stateText,
} from '@/features/equipment';
import { AlarmLevelBadge, RemoveButton, StatusBadge } from '@/shared/ui';
import { nameOrUnnamed } from '@/shared/lib';

/** 點位列中有自己作用的控制項；點其餘位置（含空白處）都開啟點位設定。 */
const isRowControl = (target: EventTarget) =>
  target instanceof Element &&
  target.closest('button:not(.link-button), input, select, label') !== null;

/** 已綁定點位的一列。 */
export function PointRow({
  point: item,
  data,
  connections,
  selected,
  addressSelect,
  check,
  onOpen,
  onRemove,
}: {
  point: Point;
  data: EquipmentData;
  connections: readonly ModbusConnection[];
  selected: boolean;
  /** 表計項目改用位址下拉選單 */
  addressSelect?: ReactNode;
  /** 表計項目改用顯示勾選框取代移除按鈕 */
  check?: ReactNode;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const syncProblems = useSyncStatus().problems;
  const address = data.addresses.find((a) => a.id === item.addressId);
  const module = data.modules.find((m) => m.id === address?.moduleId);
  const problem =
    pointProblem(item, data) || rejectedText(item.id, syncProblems);
  return (
    <tr
      aria-selected={selected}
      onClick={(event) => {
        if (isRowControl(event.target)) return;
        onOpen();
      }}
    >
      <th scope="row">
        <button type="button" className="link-button">
          {nameOrUnnamed(item.pointName)}
        </button>
        <small className="point-sub">{stateText(item)}</small>
      </th>
      <td className="address-cell" title={decodeSummary(item.decode, data)}>
        {addressSelect ?? (
          <strong className="address-ref">{rangeLabel(item, data)}</strong>
        )}
        <small className="point-sub">{moduleSource(module, connections)}</small>
        {!module?.online && (
          <>
            {' '}
            <StatusBadge status="offline" />
          </>
        )}
        {problem && (
          <span className="lost" title={problem}>
            {' '}
            ⚠
          </span>
        )}
      </td>
      <td title={item.writable ? accessSummary(item, data) : undefined}>
        {item.writable ? '控制' : '唯讀'}
      </td>
      <td title={alarmSummary(item) || undefined}>
        {alarmLevelOf(item) && <AlarmLevelBadge level={alarmLevelOf(item)} />}
      </td>
      <td>
        {check ?? (
          <RemoveButton
            label={`移除點位 ${nameOrUnnamed(item.pointName)}`}
            onClick={onRemove}
          />
        )}
      </td>
    </tr>
  );
}
