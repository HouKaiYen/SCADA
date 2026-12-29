import type { EquipmentData } from '@/features/equipment';

export function EquipmentTemplateAction({
  data,
  equipmentId,
}: {
  data: EquipmentData;
  equipmentId: string;
}) {
  const addressIds = new Set(
    data.points
      .filter((point) => point.equipmentId === equipmentId)
      .map((point) => point.addressId),
  );
  const sourceIds = new Set(
    data.addresses
      .filter((address) => addressIds.has(address.id))
      .map((address) => address.moduleId),
  );
  const sources = data.modules.filter((module) => sourceIds.has(module.id));
  return (
    <form
      action="/engineering/device-files"
      className="equipment-head__template"
    >
      {sources.length > 1 ? (
        <select name="module" aria-label="設定檔通訊來源">
          {sources.map((source) => (
            <option key={source.id} value={source.id}>
              {source.name}
            </option>
          ))}
        </select>
      ) : (
        <input type="hidden" name="module" value={sources[0]?.id ?? ''} />
      )}
      <button
        type="submit"
        disabled={!sources.length}
        title={sources.length ? undefined : '請先綁定通訊位址'}
      >
        存成設備設定檔
      </button>
    </form>
  );
}
