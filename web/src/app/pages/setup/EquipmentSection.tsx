import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { sessionQuery } from '@/features/auth';
import { loadConnections } from '@/features/communication';
import {
  EditLockNotice,
  takeOverEditLock,
  useEditClaim,
  type EquipmentData,
} from '@/features/equipment';
import { useBoardPlacement } from '@/features/point-board';
import { confirmAction } from '@/shared/ui';
import { EquipmentAddForms } from './equipment-section/EquipmentAddForms';
import { EquipmentDetail } from './equipment-section/EquipmentDetail';
import { EquipmentList } from './equipment-section/EquipmentList';
import { PointSideEditor } from './equipment-section/PointSideEditor';
import { useEquipmentFilter } from './equipment-section/use-equipment-filter';
import { useEquipmentSelection } from './equipment-section/use-equipment-selection';
import { usePointBinding } from './equipment-section/use-point-binding';

/** ③ 主要流程：依子系統與頁面建立設備，在設備底下挑選通訊位址綁定為點位。 */
export function EquipmentSection({
  data,
  initialEquipment,
  initialPoint,
  onChange: changeData,
  onImported,
  onCheckAddress,
}: {
  data: EquipmentData;
  /** 進入時開啟的設備；不存在時開啟第一台 */
  initialEquipment?: string;
  /** 進入時開啟設定的點位 */
  initialPoint?: string;
  onChange: (next: EquipmentData) => void;
  onImported: (message: string) => void;
  onCheckAddress: (addressId: string) => void;
}) {
  const boardPlacement = useBoardPlacement();
  // 點位位址顯示模組所在的連線（IP 或序列埠）與 Slave ID
  const connections = loadConnections();
  const filter = useEquipmentFilter(data);
  const selection = useEquipmentSelection(data, initialEquipment, initialPoint);
  const { selected, selectEquipment } = selection;
  // 他人正在編輯這台設備時唯讀：所有修改一律不送出，編輯區的控制項也停用
  const { state: claim, recheck } = useEditClaim(selected);
  const locked = claim.status === 'blocked';
  const onChange = locked ? ignoreChange : changeData;
  const session = useQuery(sessionQuery);
  const [creating, setCreating] = useState<'new' | 'copy' | 'template'>();

  const { equipmentList } = filter;
  const equipment = data.equipment.find((item) => item.id === selected);
  const binding = usePointBinding({ data, equipment, onChange, selection });

  async function removeEquipment() {
    if (!equipment) return;
    const count = data.points.filter(
      (item) => item.equipmentId === equipment.id,
    ).length;
    if (
      !(await confirmAction({
        action: '刪除',
        message: `確定刪除「${equipment.name}」及其 ${count} 個點位？通訊位址會保留為未使用。`,
        danger: true,
      }))
    )
      return;
    onChange({
      ...data,
      equipment: data.equipment.filter((item) => item.id !== equipment.id),
      points: data.points.filter((item) => item.equipmentId !== equipment.id),
    });
    // 改選清單中的下一台設備，維持版面
    const rest = equipmentList.filter((item) => item.id !== equipment.id);
    const index = equipmentList.findIndex((item) => item.id === equipment.id);
    selectEquipment((rest[Math.min(index, rest.length - 1)] ?? rest[0])?.id);
  }

  return (
    <div className="equipment-step">
      <div className="equipment-layout" data-editing>
        <EquipmentList
          data={data}
          filter={filter}
          selected={selected}
          onSelect={selectEquipment}
          onAdd={() => setCreating('new')}
        >
          <EquipmentAddForms
            mode={creating}
            data={data}
            equipment={equipment}
            filter={filter}
            connections={connections}
            onChange={onChange}
            onClose={() => setCreating(undefined)}
            onCreated={selectEquipment}
            onImported={onImported}
            onUseTemplate={() => setCreating('template')}
          />
        </EquipmentList>

        {equipment ? (
          <section className="panel equipment-detail" aria-label="設備點位">
            <EditLockNotice
              state={claim}
              ownName={session.data?.username}
              canTakeOver={session.data?.manageRoles === true}
              onTakeOver={() =>
                void takeOverEditLock(equipment.id).then(recheck, recheck)
              }
            />
            <fieldset className="lock-scope" disabled={locked}>
              <EquipmentDetail
                equipment={equipment}
                data={data}
                connections={connections}
                selection={selection}
                binding={binding}
                boardPlacement={boardPlacement}
                onChange={onChange}
                onRemove={removeEquipment}
                onCopy={() => setCreating('copy')}
              />
            </fieldset>
          </section>
        ) : (
          <section className="panel">
            <p className="hint">請從左側選擇設備，或新增設備。</p>
          </section>
        )}
        <PointSideEditor
          data={data}
          equipment={equipment}
          selection={selection}
          binding={binding}
          locked={locked}
          boardPlacement={boardPlacement}
          onChange={onChange}
          onCheckAddress={onCheckAddress}
        />
      </div>
    </div>
  );
}

const ignoreChange = () => undefined;
