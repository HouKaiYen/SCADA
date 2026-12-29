import { Fragment, useState, type ReactNode } from 'react';
import { confirmAction } from '@/shared/ui';
import { modulesOf, type CommunicationModule } from '../model/address';
import { moduleStatus, type AddressUsage } from '../model/address-usage';
import type { LinkStatus } from '../model/communication';
import type { CommunicationData } from '../model/communication-data';
import { AddressSection } from './AddressSection';
import { type ModuleValues } from '../model/module-form';
import { ModuleForm } from './ModuleForm';
import { moduleColumns } from './ModuleFormRow';
import type { ReportSaveError } from './use-communication-edit';
import './address.css';

/** 頁面替換新增表單時取得的內容。 */
export type NewModuleProps = {
  /** 同一連線的模組，檢查 Unit ID 是否重複 */
  readonly modules: readonly CommunicationModule[];
  /** 只建立模組 */
  readonly onSubmit: (values: ModuleValues, again: boolean) => Promise<boolean>;
  /** 已由頁面建立完成：展開該模組，並在上方顯示說明 */
  readonly onCreated: (moduleId: string, note: string) => void;
  readonly onCancel: () => void;
};

/** ② 連線底下的通訊模組，展開可管理模組的通訊位址。 */
export function ModuleSection({
  connectionId,
  transport,
  data,
  usage,
  onChange,
  onReject,
  renderStatus,
  startNew = false,
  renderNew,
  renderActions,
}: {
  connectionId: string;
  transport: 'tcp' | 'rtu';
  data: CommunicationData;
  /** 位址被點位使用的情形，由頁面提供 */
  usage: AddressUsage;
  onChange: (
    next: CommunicationData,
    message: string,
    reportError?: ReportSaveError,
  ) => Promise<boolean> | void;
  /** 操作被拒，資料不變 */
  onReject: (message: string) => void;
  renderStatus: (status: LinkStatus) => ReactNode;
  /** 一開始就打開新增表單 */
  startNew?: boolean;
  /** 以頁面的表單取代新增表單，例如可選設備設定檔 */
  renderNew?: (props: NewModuleProps) => ReactNode;
  /** 模組列另外的操作，由頁面提供 */
  renderActions?: (moduleId: string) => ReactNode;
}) {
  const [editing, setEditing] = useState(startNew ? 'new' : undefined);
  const [open, setOpen] = useState<string>();
  const [created, setCreated] = useState<{ id: string; note: string }>();
  const modules = modulesOf(data.modules, connectionId).sort(
    (a, b) => a.unitId - b.unitId,
  );

  const original = modules.find((module) => module.id === editing);

  async function submit(
    values: ModuleValues,
    again: boolean,
    reportError?: ReportSaveError,
  ) {
    if (editing === 'new') {
      const id = crypto.randomUUID();
      const saved = await onChange(
        {
          ...data,
          modules: [
            ...data.modules,
            { id, connectionId, online: true, ...values },
          ],
        },
        again
          ? `已新增「${values.name}」，請輸入下一個模組。`
          : `已新增「${values.name}」，請接著建立它的通訊位址。`,
      );
      if (saved === false) return false;
      if (again) {
        setOpen(undefined);
        return true;
      }
      setOpen(id);
    } else if (original) {
      const saved = await onChange(
        {
          ...data,
          modules: data.modules.map((item) =>
            item.id === original.id ? { ...item, ...values } : item,
          ),
        },
        `已更新「${values.name}」。`,
        reportError,
      );
      return saved !== false;
    }
    setEditing(undefined);
    return true;
  }

  async function remove(module: CommunicationModule) {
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
    if (
      !(await confirmAction({
        action: '刪除',
        message: `確定刪除「${module.name}」及其 ${ids.size} 個位址？`,
        danger: true,
      }))
    )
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

  const newForm = () =>
    renderNew?.({
      modules,
      onSubmit: submit,
      onCreated(id, note) {
        setEditing(undefined);
        setOpen(id);
        setCreated({ id, note });
      },
      onCancel: () => setEditing(undefined),
    }) ?? formFor();

  const formFor = (module?: CommunicationModule) => (
    <ModuleForm
      module={module}
      modules={modules}
      transport={transport}
      onSubmit={submit}
      onCancel={() => setEditing(undefined)}
    />
  );

  return (
    <div className="module-list">
      <table>
        <thead>
          <tr>
            <th scope="col">Unit ID</th>
            <th scope="col">通訊模組</th>
            <th scope="col">設備設定檔</th>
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
              <td colSpan={moduleColumns}>尚未建立通訊模組。</td>
            </tr>
          )}
          {modules.map((module) => {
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
                  <td>{module.templateName ?? '—'}</td>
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
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => setEditing(module.id)}
                      >
                        編輯
                      </button>
                      {renderActions?.(module.id)}
                      <button
                        type="button"
                        className="danger"
                        onClick={() => remove(module)}
                      >
                        刪除
                      </button>
                    </div>
                  </td>
                </tr>
                {expanded && (
                  <tr>
                    <td colSpan={moduleColumns}>
                      {created?.id === module.id && (
                        <p className="module-created">{created.note}</p>
                      )}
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
          {editing === 'new' && newForm()}
        </tbody>
      </table>
      {original && formFor(original)}
      {editing !== 'new' && (
        <button
          type="button"
          className="link-button"
          onClick={() => setEditing('new')}
        >
          ＋ 新增通訊模組
        </button>
      )}
    </div>
  );
}
