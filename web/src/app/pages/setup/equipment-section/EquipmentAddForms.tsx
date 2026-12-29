import type { ModbusConnection } from '@/features/communication';
import { DeviceImportDialog } from '@/features/device-templates';
import {
  newEquipment,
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
  connections,
  onChange,
  onClose,
  onCreated,
  onImported,
  onUseTemplate,
}: {
  mode: 'new' | 'copy' | 'template' | undefined;
  data: EquipmentData;
  /** 目前開啟的設備，複製時的來源 */
  equipment: Equipment | undefined;
  filter: EquipmentFilter;
  connections: readonly ModbusConnection[];
  onChange: (next: EquipmentData) => void;
  onClose: () => void;
  onCreated: (id: string) => void;
  onImported: (message: string) => void;
  onUseTemplate: () => void;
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
          onUseTemplate={onUseTemplate}
          onCreate={(values) => {
            const id = crypto.randomUUID();
            onChange({
              ...data,
              equipment: [...data.equipment, newEquipment(id, values)],
            });
            onClose();
            onCreated(id);
          }}
        />
      )}
      {mode === 'template' && (
        <DeviceImportDialog
          mode="create"
          connections={connections}
          data={data}
          onCancel={onClose}
          onImported={(message) => {
            onClose();
            onImported(message);
          }}
        />
      )}
    </>
  );
}
