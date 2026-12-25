import { Fragment, useState, type ReactNode } from 'react';
import { modulesOf, type CommunicationModule } from '../model/address';
import { moduleStatus, type AddressUsage } from '../model/address-usage';
import type { LinkStatus } from '../model/communication';
import type { CommunicationData } from '../model/communication-data';
import { AddressSection } from './AddressSection';
import './address.css';

type Draft = {
  name: string;
  unitId: string;
  registerBlock: string;
  coilBlock: string;
};
const emptyDraft: Draft = {
  name: '',
  unitId: '',
  registerBlock: '',
  coilBlock: '',
};

/** 一次讀取的數量；設備不支援一次讀多個時可調小，1 為逐一讀取。 */
const blocks = [
  { key: 'registerBlock', label: '一次讀取暫存器數', max: 125, usual: 64 },
  { key: 'coilBlock', label: '一次讀取線圈數', max: 2000, usual: 512 },
] as const;

const unitRange = (transport: 'tcp' | 'rtu') =>
  transport === 'tcp' ? { min: 0, max: 255 } : { min: 1, max: 247 };

/** ② 連線底下的通訊模組，展開可管理模組的通訊位址。 */
export function ModuleSection({
  connectionId,
  transport,
  data,
  usage,
  onChange,
  onReject,
  renderStatus,
}: {
  connectionId: string;
  transport: 'tcp' | 'rtu';
  data: CommunicationData;
  /** 位址被點位使用的情形，由頁面提供 */
  usage: AddressUsage;
  onChange: (next: CommunicationData, message: string) => void;
  /** 操作被拒，資料不變 */
  onReject: (message: string) => void;
  renderStatus: (status: LinkStatus) => ReactNode;
}) {
  const [editing, setEditing] = useState<string>();
  const [open, setOpen] = useState<string>();
  const [draft, setDraft] = useState(emptyDraft);
  const [errors, setErrors] = useState<Partial<Draft>>({});
  const modules = modulesOf(data.modules, connectionId).sort(
    (a, b) => a.unitId - b.unitId,
  );
  const { min, max } = unitRange(transport);

  function start(module?: CommunicationModule) {
    setEditing(module?.id ?? 'new');
    setErrors({});
    setDraft(
      module
        ? {
            name: module.name,
            unitId: String(module.unitId),
            registerBlock: String(module.registerBlock ?? ''),
            coilBlock: String(module.coilBlock ?? ''),
          }
        : {
            ...emptyDraft,
            unitId: String(
              Math.max(min, ...modules.map((item) => item.unitId + 1)),
            ),
          },
    );
  }

  function submit() {
    const next: Partial<Draft> = {};
    const unitId = Number(draft.unitId);
    if (draft.name.trim() === '') next.name = '模組名稱不可空白';
    if (!/^\d+$/.test(draft.unitId) || unitId < min || unitId > max)
      next.unitId = `Unit ID 須為 ${min}–${max}`;
    else {
      const used = modules.find(
        (item) => item.unitId === unitId && item.id !== editing,
      );
      if (used) next.unitId = `Unit ID ${unitId} 已被「${used.name}」使用`;
    }
    for (const block of blocks) {
      const text = draft[block.key].trim();
      if (text && (!/^\d+$/.test(text) || +text < 1 || +text > block.max))
        next[block.key] = `${block.label}須為 1–${block.max}`;
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const values = {
      name: draft.name.trim(),
      unitId,
      registerBlock: Number(draft.registerBlock) || undefined,
      coilBlock: Number(draft.coilBlock) || undefined,
    };
    if (editing === 'new') {
      const id = crypto.randomUUID();
      onChange(
        {
          ...data,
          modules: [
            ...data.modules,
            { id, connectionId, online: true, ...values },
          ],
        },
        `已新增「${values.name}」，請接著建立它的通訊位址。`,
      );
      setOpen(id);
    } else {
      onChange(
        {
          ...data,
          modules: data.modules.map((item) =>
            item.id === editing ? { ...item, ...values } : item,
          ),
        },
        `已更新「${values.name}」。`,
      );
    }
    setEditing(undefined);
  }

  function remove(module: CommunicationModule) {
    const ids = new Set(
      data.addresses
        .filter((item) => item.moduleId === module.id)
        .map((item) => item.id),
    );
    const assigned = usage.boundTo(module.id);
    if (assigned > 0) {
      onReject(
        `「${module.name}」有 ${assigned} 個位址已分配給設備，請先在 ③ 取消分配。`,
      );
      return;
    }
    if (!window.confirm(`確定刪除「${module.name}」及其 ${ids.size} 個位址？`))
      return;
    onChange(
      {
        ...data,
        modules: data.modules.filter((item) => item.id !== module.id),
        addresses: data.addresses.filter((item) => !ids.has(item.id)),
      },
      `已刪除「${module.name}」。`,
    );
  }

  const form = (
    <tr className="module-form">
      <td colSpan={5}>
        <form
          className="module-form-fields"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label>
            模組名稱
            <input
              value={draft.name}
              placeholder="例如 IO 模組 IO-B1B"
              aria-invalid={errors.name ? true : undefined}
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
            />
            {errors.name && <span className="field-error">{errors.name}</span>}
          </label>
          <label>
            Unit ID（{min}–{max}）
            <input
              inputMode="numeric"
              value={draft.unitId}
              aria-invalid={errors.unitId ? true : undefined}
              onChange={(event) =>
                setDraft({ ...draft, unitId: event.target.value })
              }
            />
            {errors.unitId && (
              <span className="field-error">{errors.unitId}</span>
            )}
          </label>
          {blocks.map((block) => (
            <label key={block.key}>
              {block.label}（1–{block.max}）
              <input
                inputMode="numeric"
                value={draft[block.key]}
                placeholder={`預設 ${block.usual}`}
                aria-invalid={errors[block.key] ? true : undefined}
                onChange={(event) =>
                  setDraft({ ...draft, [block.key]: event.target.value })
                }
              />
              {errors[block.key] && (
                <span className="field-error">{errors[block.key]}</span>
              )}
            </label>
          ))}
          <button className="primary">
            {editing === 'new' ? '新增模組' : '儲存'}
          </button>
          <button type="button" onClick={() => setEditing(undefined)}>
            取消
          </button>
        </form>
      </td>
    </tr>
  );

  return (
    <div className="module-list">
      <table>
        <thead>
          <tr>
            <th scope="col">Unit ID</th>
            <th scope="col">通訊模組</th>
            <th scope="col">通訊位址</th>
            <th scope="col">通訊狀態</th>
            <th scope="col">
              <span className="visually-hidden">操作</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {modules.length === 0 && editing !== 'new' && (
            <tr>
              <td colSpan={5}>尚未建立通訊模組。</td>
            </tr>
          )}
          {modules.map((module) => {
            if (editing === module.id)
              return <Fragment key={module.id}>{form}</Fragment>;
            const addresses = data.addresses.filter(
              (item) => item.moduleId === module.id,
            );
            const assigned = usage.boundTo(module.id);
            const expanded = open === module.id;
            return (
              <Fragment key={module.id}>
                <tr>
                  <td>{module.unitId}</td>
                  <th scope="row">{module.name}</th>
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? undefined : module.id)}
                    >
                      {addresses.length} 個（已分配 {assigned}）
                      {expanded ? ' ▲' : ' ▼'}
                    </button>
                  </td>
                  <td>{renderStatus(moduleStatus(module, usage))}</td>
                  <td>
                    <div className="row-actions">
                      <button type="button" onClick={() => start(module)}>
                        編輯
                      </button>
                      <button type="button" onClick={() => remove(module)}>
                        刪除
                      </button>
                    </div>
                  </td>
                </tr>
                {expanded && (
                  <tr>
                    <td colSpan={5}>
                      <AddressSection
                        module={module}
                        data={data}
                        usage={usage}
                        onChange={onChange}
                        onReject={onReject}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {editing === 'new' && form}
        </tbody>
      </table>
      {editing === undefined && (
        <button type="button" className="link-button" onClick={() => start()}>
          ＋ 新增通訊模組
        </button>
      )}
    </div>
  );
}
