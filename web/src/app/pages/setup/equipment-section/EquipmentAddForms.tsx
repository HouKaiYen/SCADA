import {
  defaultEquipmentIcon,
  EquipmentCopyForm,
  NewEquipmentDialog,
  type Equipment,
  type EquipmentData,
} from '@/features/equipment';
import type { EquipmentFilter } from './use-equipment-filter';

/** 新增或複製設備的表單；完成後開啟新設備。 */
export function EquipmentAddForms({
  mode,
  data,
  equipment,
  filter,
  onChange,
  onClose,
  onCreated,
}: {
  mode: 'new' | 'copy' | undefined;
  data: EquipmentData;
  /** 目前開啟的設備，複製時的來源 */
  equipment: Equipment | undefined;
  filter: EquipmentFilter;
  onChange: (next: EquipmentData) => void;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { subsystemFilter, floorFilter } = filter;
  return (
    <>
      {mode === 'copy' && equipment && (
        <EquipmentCopyForm
          key={equipment.id}
          equipment={equipment}
          data={data}
          onCancel={onClose}
          onCopied={(next, id) => {
            onChange(next);
            onClose();
            onCreated(id);
          }}
        />
      )}
      {mode === 'new' && (
        <NewEquipmentDialog
          data={data}
          defaultSubsystem={
            subsystemFilter === 'all' ? undefined : subsystemFilter
          }
          defaultFloor={floorFilter === 'all' ? undefined : floorFilter}
          onCancel={onClose}
          onCreate={(values) => {
            const id = crypto.randomUUID();
            onChange({
              ...data,
              equipment: [
                ...data.equipment,
                {
                  id,
                  ...values,
                  icon:
                    values.meter?.kind === 'water'
                      ? 'waterMeter'
                      : defaultEquipmentIcon(values.subsystemId),
                },
              ],
            });
            onClose();
            onCreated(id);
          }}
        />
      )}
    </>
  );
}
