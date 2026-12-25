import {
  AddressPicker,
  lightingSlotLabel,
  PointEditor,
  PointPagesField,
  type Equipment,
  type EquipmentData,
} from '@/features/equipment';
import type { useBoardPlacement } from '@/features/point-board';
import { pointLinks } from '../point-links';
import type { EquipmentSelection } from './use-equipment-selection';
import type { usePointBinding } from './use-point-binding';

/** 右側點位設定欄：挑選位址、編輯點位與點位顯示頁面。 */
export function PointSideEditor({
  data,
  equipment,
  selection,
  binding,
  locked,
  boardPlacement,
  onChange,
  onCheckAddress,
}: {
  data: EquipmentData;
  equipment: Equipment | undefined;
  selection: EquipmentSelection;
  binding: ReturnType<typeof usePointBinding>;
  locked: boolean;
  boardPlacement: ReturnType<typeof useBoardPlacement>;
  onChange: (next: EquipmentData) => void;
  onCheckAddress: (addressId: string) => void;
}) {
  const { selected, selectedPoint, setSelectedPoint, picking, setPicking } =
    selection;
  const points = data.points.filter((item) => item.equipmentId === selected);
  const point = points.find((item) => item.id === selectedPoint);
  const pointAddress = data.addresses.find(
    (item) => item.id === point?.addressId,
  );
  const sideOpen =
    picking !== undefined || (point && pointAddress) !== undefined;
  function closeSide() {
    setPicking(undefined);
    setSelectedPoint(undefined);
  }
  const lastModule = data.addresses.find(
    (item) => item.id === points.at(-1)?.addressId,
  )?.moduleId;

  return (
    <aside
      className="panel side-editor"
      aria-label="點位設定"
      data-empty={sideOpen ? undefined : true}
    >
      <fieldset className="lock-scope" disabled={locked}>
        <div className="side-editor-head">
          {sideOpen && (
            <button
              type="button"
              aria-label="關閉點位設定，回到設備清單"
              onClick={closeSide}
            >
              ✕ 關閉
            </button>
          )}
          <strong>{equipment?.name ?? '點位設定'}</strong>
        </div>
        {!sideOpen && (
          <p className="hint side-editor-empty">
            {equipment
              ? '點選點位表中的點位，即可在這裡設定通訊位址、解碼、讀寫與警報；按「＋ 綁定點位」可從通訊位址挑選並綁定新的點位。'
              : '請先從左側選擇或新增設備。'}
          </p>
        )}
        {picking && equipment && (
          <AddressPicker
            data={data}
            initialModule={
              picking.mode === 'replace' ? pointAddress?.moduleId : lastModule
            }
            title={
              picking.mode === 'slot'
                ? `為「${equipment.name}」綁定${lightingSlotLabel[picking.slot]}：選擇通訊位址`
                : picking.mode === 'add'
                  ? `為「${equipment.name}」綁定點位：選擇通訊位址`
                  : '更換通訊位址'
            }
            onPick={binding.pick}
            onCancel={() => setPicking(undefined)}
          />
        )}

        {point && pointAddress && !picking && (
          <PointEditor
            key={point.id}
            point={point}
            address={pointAddress}
            data={data}
            onChange={onChange}
            onRemoved={() => setSelectedPoint(undefined)}
            onChangeAddress={() =>
              setPicking({ mode: 'replace', pointId: point.id })
            }
            links={pointLinks}
          />
        )}
        {equipment && point && pointAddress && !picking && (
          <PointPagesField
            key={`pages-${point.id}`}
            equipment={equipment}
            point={point}
            boardPlacement={boardPlacement}
            onPlacementsChange={(placements) =>
              onChange({
                ...data,
                points: data.points.map((item) =>
                  item.id === point.id ? { ...item, placements } : item,
                ),
              })
            }
          />
        )}
        {point && pointAddress && !picking && (
          <button
            type="button"
            className="link-button"
            onClick={() => onCheckAddress(pointAddress.id)}
          >
            在位址檢查中查看此位址
          </button>
        )}
      </fieldset>
    </aside>
  );
}
