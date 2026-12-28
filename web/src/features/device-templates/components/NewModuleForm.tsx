import { useState } from 'react';
import {
  ModuleFields,
  ModuleFormRow,
  useModuleDraft,
  moduleValues,
  validateModule,
  type ModbusConnection,
  type ModuleErrors,
  type NewModuleProps,
} from '@/features/communication';
import {
  homePageLabel,
  siteInfo,
  type EquipmentData,
} from '@/features/equipment';
import { hasPages } from '@/features/subsystems';
import { allMessages, saveFailure } from '@/shared/api';
import { SegmentedTabs } from '@/shared/ui';
import {
  importDevices,
  importModuleAddresses,
} from '../api/device-import-source';
import { useTemplateLibrary } from '../hooks/use-template-library';
import { ModulePreview } from './ModulePreview';
import { defaultEquipmentName } from '../model/device-import-plan';
import {
  parseLoops,
  moduleAddresses,
  type DeviceTemplate,
} from '../model/device-template';
import { planNewModule } from '../model/new-module';
import { TemplateFileButton } from './TemplateFileButton';
import { TemplateSelect } from './TemplateSelect';
import './device-templates.css';

/** ② 新增通訊模組：可選設備設定檔，一次建立模組、位址、設備與點位。 */
export function NewModuleForm({
  connection,
  connections,
  modules,
  data,
  onSubmit,
  onCreated,
  onImported,
  onCancel,
}: NewModuleProps & {
  readonly connection: ModbusConnection;
  readonly connections: readonly ModbusConnection[];
  readonly data: EquipmentData;
  /** 伺服器已建立完成，由頁面重新讀取 */
  readonly onImported: (message: string) => unknown;
}) {
  const { transport } = connection;
  const site = siteInfo();
  const library = useTemplateLibrary();
  const { draft, setDraft, nameRef, advance } = useModuleDraft(
    undefined,
    modules,
    transport,
  );
  // 使用者自己填過名稱後，換設定檔不再覆蓋
  const [named, setNamed] = useState(false);
  const [template, setTemplate] = useState<DeviceTemplate>();
  const [scope, setScope] = useState<'communication' | 'equipment'>(
    'communication',
  );
  const withEquipment = scope === 'equipment';
  const [loops, setLoops] = useState('');
  const [equipmentName, setEquipmentName] = useState('');
  const [pageId, setPageId] = useState('');
  const [errors, setErrors] = useState<ModuleErrors>({});
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [saving, setSaving] = useState(false);

  function choose(next: DeviceTemplate | undefined) {
    setTemplate(next);
    setDraft({
      ...draft,
      name: named ? draft.name : (next?.name ?? ''),
      registerBlock: next ? String(next.registerBlock) : '',
      coilBlock: next ? String(next.coilBlock) : '',
    });
    setLoops('');
    setEquipmentName(next ? defaultEquipmentName(next) : '');
    setPageId('');
    setErrors({});
    setProblems([]);
  }
  async function importFile(file: File) {
    setProblems([]);
    try {
      const saved = await library.importFile(file);
      if (saved.protocol === 'modbus') choose(saved);
      else
        setProblems([
          `「${saved.name}」是 BACnet/IP 型號，已存進系統；請到「匯入設備」使用。`,
        ]);
    } catch (error) {
      setProblems([saveFailure(error)]);
    }
  }

  function continueAdding() {
    advance();
    setNamed(false);
    if (withEquipment) setEquipmentName('');
  }
  async function submit(again: boolean) {
    if (saving) return;
    try {
      if (!template) {
        const next = validateModule(draft, modules, transport);
        setErrors(next);
        if (Object.keys(next).length) return;
        setSaving(true);
        if (!(await onSubmit(moduleValues(draft), again))) return;
      } else {
        const created = withEquipment
          ? await createEquipment(template)
          : await createAddresses(template);
        if (!created) return;
        await onImported(created.message);
        if (!again) onCreated(created.id, created.note);
      }
      if (again) continueAdding();
    } catch (error) {
      setProblems(allMessages(error).map(({ message }) => message));
    } finally {
      setSaving(false);
    }
  }
  async function createAddresses(chosen: DeviceTemplate) {
    const issues = Object.values(validateModule(draft, modules, transport));
    if (!addresses?.length)
      issues.push('迴路須為 1–' + chosen.loops + ' 的編號');
    setProblems(issues);
    if (issues.length || !addresses?.length) return;
    const { unitId, name, registerBlock, coilBlock } = moduleValues(draft);
    setSaving(true);
    const { moduleId } = await importModuleAddresses({
      connection: { id: connection.id },
      module: { name, unitId, templateName: chosen.name },
      registerBlock,
      coilBlock,
      addresses,
    });
    return {
      id: moduleId,
      message: `已新增「${name}」和 ${addresses.length} 個通訊位址。`,
      note: `已建立 ${addresses.length} 個通訊位址，可到③分配給設備。`,
    };
  }
  async function createEquipment(chosen: DeviceTemplate) {
    const { plan, problems: found } = planNewModule(
      { template: chosen, draft, loops, equipmentName, pageId },
      connection,
      modules,
      connections,
      data,
      site,
    );
    setProblems(found);
    if (!plan || found.length) return;
    setSaving(true);
    const result = await importDevices(plan, connections, data);
    return {
      id: result.moduleId,
      message: `已新增「${draft.name.trim()}」，並建立 ${result.equipment} 台設備、${result.points} 個點位。`,
      note: `已一起建立 ${result.equipment} 台設備：${plan.equipment.map((item) => item.name).join('、')}。可到「③ 設備與點位」調整名稱與警報。`,
    };
  }

  const chosenLoops = template && parseLoops(loops, template.loops);
  const addresses =
    template && chosenLoops && moduleAddresses(template, chosenLoops);
  const pages =
    template && withEquipment ? site.homePagesOf(template.subsystemId) : [];

  return (
    <ModuleFormRow
      saving={saving}
      adding
      onSubmit={(again) => void submit(again)}
      onCancel={onCancel}
      notes={
        <>
          <ModulePreview
            template={template}
            addresses={addresses}
            chosenLoops={chosenLoops}
            withEquipment={withEquipment}
          />
          {problems.length > 0 && (
            <ul className="import-problems" role="alert">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
        </>
      }
    >
      <label>
        設備設定檔
        <TemplateSelect
          value={template?.id ?? ''}
          own={library.own}
          protocol="modbus"
          empty={{ label: '不使用，自己建位址' }}
          onChoose={choose}
        />
      </label>
      <TemplateFileButton
        label="匯入設定檔…"
        onPick={(file) => void importFile(file)}
      />
      <span className="break" />
      <ModuleFields
        nameRef={nameRef}
        draft={draft}
        errors={errors}
        transport={transport}
        onChange={(patch) => {
          setDraft({ ...draft, ...patch });
          if (patch.name !== undefined) setNamed(patch.name.trim() !== '');
          setProblems([]);
        }}
      />
      {template && (
        <>
          <span className="break" />
          <SegmentedTabs
            label="建立範圍"
            value={scope}
            disabled={saving}
            options={[
              { value: 'communication', label: '只建立模組和通訊位址' },
              { value: 'equipment', label: '同時建立設備與點位' },
            ]}
            onChange={(value) => {
              setScope(value);
              setProblems([]);
            }}
          />
          <label>
            迴路（空白為全部）
            <input
              value={loops}
              placeholder={`全部 1-${template.loops}`}
              onChange={(event) => {
                setLoops(event.target.value);
                setProblems([]);
              }}
            />
          </label>
          {withEquipment && (
            <label>
              設備名稱（{'{n}'} 為迴路編號）
              <input
                value={equipmentName}
                onChange={(event) => {
                  setEquipmentName(event.target.value);
                  setProblems([]);
                }}
              />
            </label>
          )}
          {withEquipment && hasPages(template.subsystemId) && (
            <label>
              頁面
              <select
                value={pageId}
                onChange={(event) => {
                  setPageId(event.target.value);
                  setProblems([]);
                }}
              >
                {pages.map((item, index) => (
                  <option key={item.id} value={index === 0 ? '' : item.id}>
                    {homePageLabel(item)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
    </ModuleFormRow>
  );
}
