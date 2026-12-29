import {
  downloadModuleTemplate,
  type Address,
  type AddressSource,
} from '@/features/communication';

/** 下載可套用至同協定通訊來源的設定檔。 */
export function SaveAsTemplate({
  module,
  addresses,
}: {
  module: AddressSource;
  addresses: readonly Address[];
}) {
  return (
    <button
      type="button"
      className="primary"
      onClick={() => downloadModuleTemplate(module, addresses)}
    >
      存成通訊模組設定檔
    </button>
  );
}
