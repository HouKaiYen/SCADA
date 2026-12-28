import {
  moduleBlocks,
  moduleValues,
  validateModule,
  type ModbusConnection,
  type ModuleDraft,
  type NewModuleProps,
} from '@/features/communication';
import type { EquipmentData } from '@/features/equipment';
import {
  equipmentPage,
  planDeviceImport,
  toImportRow,
  type ImportPlan,
  type ImportSite,
} from './device-import-plan';
import type { DeviceTemplate } from './device-template';

/** 新增模組時選了設定檔的表單內容。 */
export type NewModuleInput = {
  readonly template: DeviceTemplate;
  readonly draft: ModuleDraft;
  readonly loops: string;
  readonly equipmentName: string;
  readonly pageId: string;
};

const usualBlock = (key: 'registerBlock' | 'coilBlock') =>
  moduleBlocks.find((block) => block.key === key)!.usual;

/** 檢查整張表單並展開要建立的內容；問題一次全部列出。 */
export function planNewModule(
  { template, draft, loops, equipmentName, pageId }: NewModuleInput,
  connection: ModbusConnection,
  modules: NewModuleProps['modules'],
  connections: readonly ModbusConnection[],
  data: EquipmentData,
  site: ImportSite,
): { readonly plan?: ImportPlan; readonly problems: readonly string[] } {
  const errors = validateModule(draft, modules, connection.transport);
  const values = moduleValues(draft);
  const tcp = connection.transport === 'tcp';
  const checked = toImportRow(1, {
    template: {
      ...template,
      registerBlock: values.registerBlock ?? usualBlock('registerBlock'),
      coilBlock: values.coilBlock ?? usualBlock('coilBlock'),
    },
    host: tcp ? connection.host : connection.serialPort,
    port: tcp ? String(connection.port) : '',
    // 站號的問題已由模組欄位列出
    unitId: errors.unitId ? '1' : draft.unitId,
    loops,
    name: equipmentName,
    floor: pageId,
  });
  const problems = new Set([
    ...Object.values(errors),
    ...('problems' in checked ? checked.problems : []),
    ...equipmentPage(template, pageId, site).problems,
  ]);
  if (problems.size > 0 || !('row' in checked))
    return { problems: [...problems] };
  const plan = planDeviceImport(
    [{ ...checked.row, moduleName: values.name }],
    connections,
    data,
    site,
  )[0]!;
  return { plan, problems: plan.problems };
}
