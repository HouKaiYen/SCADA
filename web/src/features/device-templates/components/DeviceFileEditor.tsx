import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ConflictError, saveFailure } from '@/shared/api';
import { loadEquipmentData, siteInfo } from '@/features/equipment';
import {
  confirmAction,
  LeaveGuard,
  LoadingBlock,
  SegmentedTabs,
  Toast,
} from '@/shared/ui';
import { useTemplateLibrary } from '../hooks/use-template-library';
import {
  templateProblems,
  type DeviceTemplate,
} from '../model/device-template';
import { downloadTemplate } from '../model/device-template-file';
import type { OwnTemplate } from '../model/template-library';
import {
  templatesFromModule,
  type ModuleTemplate,
} from '../model/template-from-module';
import { ModuleTemplateNotes } from './ModuleTemplateNotes';
import { ModuleTemplateLibraryEditor } from './ModuleTemplateLibraryEditor';
import { TemplateEditor } from './TemplateEditor';
import { TemplateList } from './TemplateList';
import '@/features/communication';
import './device-templates.css';

const blank = (): OwnTemplate => ({
  id: crypto.randomUUID(),
  revision: 0,
  name: '',
  protocol: 'modbus',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 1,
  loopStride: 100,
  registerBlock: 64,
  coilBlock: 512,
  points: [],
});

const abandonMessage = '目前的設定檔尚未儲存，確定要放棄變更？';

/** 設備設定檔：網址帶模組時，以該模組上的設備建立新的設定檔。 */
export function DeviceFileEditor() {
  const [search, setSearch] = useSearchParams();
  const kind = search.get('kind') === 'module' ? 'module' : 'device';
  return (
    <div className="device-files">
      <SegmentedTabs
        tabs
        label="設定檔類型"
        value={kind}
        options={[
          { value: 'device', label: '設備' },
          { value: 'module', label: '通訊模組' },
        ]}
        onChange={(next) => {
          if (next !== kind) setSearch(next === 'module' ? { kind: next } : {});
        }}
      />
      <div role="tabpanel" aria-label={kind === 'module' ? '通訊模組' : '設備'}>
        {kind === 'module' ? (
          <ModuleTemplateLibraryEditor sourceId={search.get('source')} />
        ) : (
          <DeviceTemplates moduleId={search.get('module')} />
        )}
      </div>
    </div>
  );
}

function DeviceTemplates({ moduleId }: { moduleId: string | null }) {
  const library = useTemplateLibrary();
  // 名稱要避開現有的設定檔，等清單讀完再帶入
  if (moduleId && library.query.isPending)
    return <LoadingBlock what="設備設定檔" />;
  return <DeviceFiles library={library} moduleId={moduleId} />;
}

const sourcesOf = (moduleId: string | null) =>
  moduleId === null
    ? []
    : templatesFromModule(
        moduleId,
        loadEquipmentData(),
        siteInfo().pageName,
        () => crypto.randomUUID(),
      );

/** 列出內建與自己匯入的型號，並可新增、修改自己的設定檔。 */
function DeviceFiles({
  library,
  moduleId,
}: {
  library: ReturnType<typeof useTemplateLibrary>;
  moduleId: string | null;
}) {
  const [, setSearch] = useSearchParams();
  // 由現有設備推算的設定檔，與目前選擇的一種
  const [sources] = useState(() => sourcesOf(moduleId));
  const [source, setSource] = useState<number | undefined>(
    sources.length > 0 ? 0 : undefined,
  );
  const fromModule = ({ template }: ModuleTemplate): OwnTemplate => ({
    ...template,
    revision: 0,
    name: library.freeName(template.name),
  });
  // 編輯中的設定檔；沒有時顯示清單
  const [draft, setDraft] = useState<OwnTemplate | undefined>(
    () => sources[0] && fromModule(sources[0]),
  );
  const [dirty, setDirty] = useState(sources.length > 0);
  // 帶入後又修改過，改選其他設備前要確認
  const [edited, setEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState(
    moduleId && sources.length === 0
      ? '這個模組還沒有設備點位，請先在 ③ 建立。'
      : '',
  );
  // 回到清單後，重新整理不再帶入同一個模組
  useEffect(() => {
    if (moduleId && !draft) setSearch({}, { replace: true });
  }, [moduleId, draft, setSearch]);
  const problems = draft ? templateProblems(draft) : [];

  function open(template: OwnTemplate, changed: boolean) {
    setDraft(template);
    setSource(undefined);
    setDirty(changed);
    setError(undefined);
    setMessage('');
  }
  async function back() {
    if (
      dirty &&
      !(await confirmAction({
        action: '放棄變更',
        message: abandonMessage,
        danger: true,
      }))
    )
      return;
    setDraft(undefined);
    setDirty(false);
  }
  async function choose(index: number) {
    if (
      edited &&
      !(await confirmAction({
        action: '改選設備',
        message: '改選後會重新帶入，剛才的修改不保留。確定要改選？',
        danger: true,
      }))
    )
      return;
    setSource(index);
    setDraft(fromModule(sources[index]!));
    setEdited(false);
    setError(undefined);
  }
  async function save(exportFile = false) {
    if (!draft || problems.length > 0 || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      const saved = await library.save(draft);
      if (exportFile) downloadTemplate(saved);
      setDraft(undefined);
      setDirty(false);
      setMessage(`已儲存「${saved.name}」。`);
    } catch (reason) {
      setError(
        reason instanceof ConflictError && reason.code !== 'nameTaken'
          ? '內容已被他人更新，請返回清單重新開啟後再修改。'
          : saveFailure(reason),
      );
      void library.query.refetch();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="device-files">
      <LeaveGuard
        isDirty={() => dirty}
        message={abandonMessage}
        onLeave={() => {
          setDirty(false);
          setDraft(undefined);
        }}
      />
      {message && (
        <Toast key={message} title={message} onClose={() => setMessage('')} />
      )}
      {draft ? (
        <section className="panel" aria-label="編輯設定檔">
          <div className="communication-toolbar">
            <h3>{draft.name.trim() || '新的設定檔'}</h3>
            <div className="row-actions">
              <button
                type="button"
                onClick={() => void back()}
                disabled={saving}
              >
                返回清單
              </button>
              <button
                type="button"
                className="primary"
                disabled={!dirty || problems.length > 0 || saving}
                onClick={() => void save()}
              >
                {saving ? '儲存中…' : '儲存'}
              </button>
              <button
                type="button"
                disabled={problems.length > 0 || saving}
                title={
                  problems.length > 0 ? '請先修正下方列出的問題' : undefined
                }
                onClick={() => void save(true)}
              >
                儲存並匯出
              </button>
            </div>
          </div>
          {source !== undefined && (
            <ModuleTemplateNotes
              sources={sources}
              selected={source}
              onSelect={(index) => void choose(index)}
            />
          )}
          <TemplateEditor
            key={draft.id}
            value={draft}
            onChange={(next: DeviceTemplate) => {
              setDraft({ ...next, revision: draft.revision });
              setDirty(true);
              setEdited(true);
              setError(undefined);
            }}
          />
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
        </section>
      ) : (
        <TemplateList
          library={library}
          onNew={() => open(blank(), false)}
          onEdit={(template) => open(template, false)}
          onCopy={(template) =>
            open(
              {
                ...structuredClone(template),
                id: crypto.randomUUID(),
                revision: 0,
                name: library.freeName(`${template.name} 自訂`),
              },
              true,
            )
          }
        />
      )}
    </div>
  );
}
