import type { ModbusConnection } from '@/features/communication';
import {
  chooseMeterAddress,
  energySubsystem,
  MeterAddressSelect,
  MeterItemCheck,
  type Equipment,
  type EquipmentData,
  type MeterItem,
  type Point,
  type pointRows,
} from '@/features/equipment';
import { PointRow } from './PointRow';
import { UnboundMeterRow } from './UnboundMeterRow';

/** 設備的點位表；能源管理設備依表計項目列出。 */
export function PointTable({
  equipment,
  data,
  rows,
  connections,
  selectedPoint,
  onOpen,
  onChange,
  onToggleItem,
  onRemove,
}: {
  equipment: Equipment;
  data: EquipmentData;
  rows: ReturnType<typeof pointRows>;
  connections: readonly ModbusConnection[];
  selectedPoint?: string;
  onOpen: (pointId: string) => void;
  onChange: (next: EquipmentData) => void;
  onToggleItem: (item: MeterItem, shown: boolean) => void;
  onRemove: (point: Point) => void;
}) {
  return (
    <div className="address-table-scroll">
      <table className="address-table assignment-table">
        <thead>
          <tr>
            <th scope="col">點位</th>
            <th scope="col">通訊位址</th>
            <th scope="col">讀寫</th>
            <th scope="col">警報</th>
            <th scope="col">
              {equipment.subsystemId === energySubsystem ? (
                '顯示'
              ) : (
                <span className="visually-hidden">操作</span>
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={6}>尚未綁定點位，請按「＋ 綁定點位」。</td>
            </tr>
          )}
          {rows.map((row) => {
            const meterItem = row.item;
            const shown = !row.item || row.shown;
            const check = meterItem && (
              <MeterItemCheck
                item={meterItem}
                shown={shown}
                onChange={(next) => onToggleItem(meterItem, next)}
              />
            );
            const addressSelect = meterItem && (
              <MeterAddressSelect
                equipment={equipment}
                item={meterItem}
                data={data}
                onChoose={(chosen) =>
                  onChange(
                    chooseMeterAddress(data, equipment, meterItem, chosen),
                  )
                }
              />
            );
            if (!row.point)
              return (
                meterItem && (
                  <UnboundMeterRow
                    key={meterItem.key}
                    item={meterItem}
                    shown={shown}
                    addressSelect={addressSelect}
                    check={check}
                  />
                )
              );
            const item = row.point;
            return (
              <PointRow
                key={item.id}
                point={item}
                data={data}
                connections={connections}
                selected={item.id === selectedPoint}
                addressSelect={addressSelect}
                check={check}
                onOpen={() => onOpen(item.id)}
                onRemove={() => onRemove(item)}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
