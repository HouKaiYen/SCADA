import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  downloadModuleTemplate,
  moduleTemplateOf,
  parseModuleTemplate,
  serializeModuleTemplate,
  useModuleTemplateLibrary,
  type ModuleTemplate,
  type StoredModuleTemplate,
} from '@/features/communication';
import { loadEquipmentData } from '@/features/equipment';
import { saveFailure } from '@/shared/api';
import {
  confirmAction,
  LeaveGuard,
  LoadingBlock,
  LoadError,
  Toast,
} from '@/shared/ui';
import { freeTemplateName } from '../model/template-library';
import {
  blankModuleTemplate,
  ModuleTemplateFields,
} from './ModuleTemplateFields';
import { TemplateFileButton } from './TemplateFileButton';

const fresh = (template: ModuleTemplate): StoredModuleTemplate => ({
  ...template,
  id: crypto.randomUUID(),
  revision: 0,
});
const abandon = '目前的設定檔尚未儲存，確定要放棄變更？';

export function ModuleTemplateLibraryEditor({
  sourceId,
}: {
  sourceId: string | null;
}) {
  const library = useModuleTemplateLibrary();
  if (sourceId && library.query.isPending)
    return <LoadingBlock what="通訊模組設定檔" />;
  return <ModuleTemplates sourceId={sourceId} library={library} />;
}

function ModuleTemplates({
  sourceId,
  library,
}: {
  sourceId: string | null;
  library: ReturnType<typeof useModuleTemplateLibrary>;
}) {
  const [, setSearch] = useSearchParams();
  const [draft, setDraft] = useState<StoredModuleTemplate | undefined>(() => {
    if (!sourceId) return undefined;
    const data = loadEquipmentData();
    const source = data.modules.find((item) => item.id === sourceId);
    if (!source) return undefined;
    const template = moduleTemplateOf(source, data.addresses);
    return fresh({
      ...template,
      name: freeTemplateName(template.name, library.items),
    });
  });
  const [dirty, setDirty] = useState(Boolean(draft));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState(
    sourceId && !draft ? '找不到來源通訊模組。' : '',
  );

  useEffect(() => {
    if (sourceId && !draft) setSearch({ kind: 'module' }, { replace: true });
  }, [sourceId, draft, setSearch]);

  function open(next: StoredModuleTemplate | undefined, changed = false) {
    setDraft(next);
    setDirty(changed);
    setProblem('');
  }

  async function attempt(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      await work();
    } catch (error) {
      setProblem(saveFailure(error));
    } finally {
      setBusy(false);
    }
  }

  function save(exportFile = false) {
    if (!draft) return Promise.resolve();
    return attempt(async () => {
      parseModuleTemplate(serializeModuleTemplate(draft));
      const saved = await library.save(draft);
      if (exportFile) downloadModuleTemplate(saved);
      open(undefined);
      setMessage(`已儲存「${saved.name}」。`);
    });
  }

  async function back() {
    if (
      !dirty ||
      (await confirmAction({
        action: '放棄變更',
        message: abandon,
        danger: true,
      }))
    )
      open(undefined);
  }

  async function remove(item: StoredModuleTemplate) {
    if (
      !(await confirmAction({
        action: '刪除',
        message: `確定刪除「${item.name}」？`,
        danger: true,
      }))
    )
      return;
    await attempt(async () => {
      await library.remove(item);
      setMessage(`已刪除「${item.name}」。`);
    });
  }

  return (
    <div className="device-files communication">
      <LeaveGuard isDirty={() => dirty} message={abandon} />
      {message && (
        <Toast key={message} title={message} onClose={() => setMessage('')} />
      )}
      {draft ? (
        <section className="panel" aria-label="編輯通訊模組設定檔">
          <div className="communication-toolbar">
            <h3>{draft.name || '新的通訊模組設定檔'}</h3>
            <div className="row-actions">
              <button type="button" disabled={busy} onClick={() => void back()}>
                返回清單
              </button>
              <button
                type="button"
                className="primary"
                disabled={!dirty || busy}
                onClick={() => void save()}
              >
                {busy ? '儲存中…' : '儲存'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void save(true)}
              >
                儲存並匯出
              </button>
            </div>
          </div>
          <fieldset className="lock-scope" disabled={busy}>
            <ModuleTemplateFields
              value={draft}
              onChange={(next) => {
                setDraft({ ...next, id: draft.id, revision: draft.revision });
                setDirty(true);
              }}
            />
          </fieldset>
          {problem && (
            <p role="alert" className="field-error">
              {problem}
            </p>
          )}
        </section>
      ) : (
        <section className="panel" aria-label="通訊模組設定檔">
          <div className="communication-toolbar">
            <h3>通訊模組設定檔</h3>
            <div className="row-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => open(fresh(blankModuleTemplate()), true)}
              >
                開新檔
              </button>
              <TemplateFileButton
                label="匯入設定檔…"
                onPick={(file) =>
                  void attempt(async () => {
                    const template = parseModuleTemplate(await file.text());
                    open(
                      fresh({
                        ...template,
                        name: freeTemplateName(template.name, library.items),
                      }),
                      true,
                    );
                  })
                }
              />
            </div>
          </div>
          {problem && (
            <p className="field-error" role="alert">
              {problem}
            </p>
          )}
          {library.query.isPending && <LoadingBlock what="通訊模組設定檔" />}
          {library.query.isError && (
            <LoadError
              what="通訊模組設定檔"
              error={library.query.error}
              onRetry={() => void library.query.refetch()}
            />
          )}
          <div className="table-scroll">
            <table className="connection-table">
              <thead>
                <tr>
                  <th scope="col">名稱</th>
                  <th scope="col">協定</th>
                  <th scope="col">位址</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {library.items.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">{item.name}</th>
                    <td>
                      {item.protocol === 'modbus' ? 'Modbus' : 'BACnet/IP'}
                    </td>
                    <td>{item.addresses.length}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => open(item)}
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            open(
                              fresh({
                                ...item,
                                name: freeTemplateName(
                                  `${item.name} 自訂`,
                                  library.items,
                                ),
                              }),
                              true,
                            )
                          }
                        >
                          複製
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadModuleTemplate(item)}
                        >
                          匯出檔案
                        </button>
                        <button
                          type="button"
                          className="danger"
                          disabled={busy}
                          onClick={() => void remove(item)}
                        >
                          刪除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {library.query.isSuccess && !library.items.length && (
                  <tr>
                    <td colSpan={4}>尚無通訊模組設定檔。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
