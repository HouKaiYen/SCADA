import { type CommunicationModule } from './address';

export type ModuleDraft = {
  name: string;
  unitId: string;
  registerBlock: string;
  coilBlock: string;
};
export type ModuleErrors = Partial<ModuleDraft>;
export type ModuleValues = Pick<
  CommunicationModule,
  'name' | 'unitId' | 'registerBlock' | 'coilBlock'
>;

/** 一次讀取的數量；設備不支援一次讀多個時可調小，1 為逐一讀取。 */
export const moduleBlocks = [
  { key: 'registerBlock', label: '一次讀取暫存器數', max: 125, usual: 64 },
  { key: 'coilBlock', label: '一次讀取線圈數', max: 2000, usual: 512 },
] as const;

export const unitRange = (transport: 'tcp' | 'rtu') =>
  transport === 'tcp' ? { min: 0, max: 255 } : { min: 1, max: 247 };

/** 從剛儲存的站號往後找，超出範圍就從第一站找空號。 */
export function nextUnitId(
  modules: readonly CommunicationModule[],
  transport: 'tcp' | 'rtu',
  last: number,
) {
  const { min, max } = unitRange(transport);
  const used = new Set(modules.map((m) => m.unitId));
  for (let step = 1; step <= max - min; step++) {
    const id = min + ((last - min + step) % (max - min + 1));
    if (!used.has(id)) return String(id);
  }
  return '';
}

/** 表單初值；新增時 Unit ID 接在同一連線現有模組之後。 */
export function moduleDraft(
  module: CommunicationModule | undefined,
  modules: readonly CommunicationModule[],
  transport: 'tcp' | 'rtu',
): ModuleDraft {
  if (module)
    return {
      name: module.name,
      unitId: String(module.unitId),
      registerBlock: String(module.registerBlock ?? ''),
      coilBlock: String(module.coilBlock ?? ''),
    };
  const { min } = unitRange(transport);
  return {
    name: '',
    unitId: String(Math.max(min, ...modules.map((item) => item.unitId + 1))),
    registerBlock: '',
    coilBlock: '',
  };
}

/** modules 為同一連線的模組，檢查 Unit ID 是否重複。 */
export function validateModule(
  draft: ModuleDraft,
  modules: readonly CommunicationModule[],
  transport: 'tcp' | 'rtu',
  original?: CommunicationModule,
): ModuleErrors {
  const errors: ModuleErrors = {};
  const { min, max } = unitRange(transport);
  const unitId = Number(draft.unitId);
  if (draft.name.trim() === '') errors.name = '模組名稱不可空白';
  if (!/^\d+$/.test(draft.unitId) || unitId < min || unitId > max)
    errors.unitId = `Unit ID 須為 ${min}–${max}`;
  else {
    const used = modules.find(
      (item) => item.unitId === unitId && item.id !== original?.id,
    );
    if (used) errors.unitId = `Unit ID ${unitId} 已被「${used.name}」使用`;
  }
  for (const block of moduleBlocks) {
    const text = draft[block.key].trim();
    if (text && (!/^\d+$/.test(text) || +text < 1 || +text > block.max))
      errors[block.key] = `${block.label}須為 1–${block.max}`;
  }
  return errors;
}

/** 通過檢查的表單轉為模組欄位；讀取數量留空表示用系統預設。 */
export const moduleValues = (draft: ModuleDraft): ModuleValues => ({
  name: draft.name.trim(),
  unitId: Number(draft.unitId),
  registerBlock: Number(draft.registerBlock) || undefined,
  coilBlock: Number(draft.coilBlock) || undefined,
});
