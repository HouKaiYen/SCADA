import { useState } from 'react';
import { ConflictError, saveFailure } from '@/shared/api';
import { confirmAction, LeaveGuard, PageSave, Toast } from '@/shared/ui';
import { useTemplateLibrary } from '../hooks/use-template-library';
import {
  templateProblems,
  type DeviceTemplate,
} from '../model/device-template';
import { downloadTemplate } from '../model/device-template-file';
import type { OwnTemplate } from '../model/template-library';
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

/** 設備設定檔：列出內建與自己匯入的型號，並可新增、修改自己的設定檔。 */
export function DeviceFileEditor() {
  const library = useTemplateLibrary();
  // 編輯中的設定檔；沒有時顯示清單
  const [draft, setDraft] = useState<OwnTemplate>();
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState('');
  const problems = draft ? templateProblems(draft) : [];

  function open(template: OwnTemplate, changed: boolean) {
    setDraft(template);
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
  async function save() {
    if (!draft || problems.length > 0 || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      const saved = await library.save(draft);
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
        onLeave={() => setDirty(false)}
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
                disabled={problems.length > 0}
                title={
                  problems.length > 0 ? '請先修正下方列出的問題' : undefined
                }
                onClick={() => downloadTemplate(draft)}
              >
                下載檔案
              </button>
              <button type="button" onClick={() => void back()}>
                返回清單
              </button>
            </div>
          </div>
          <TemplateEditor
            key={draft.id}
            value={draft}
            onChange={(next: DeviceTemplate) => {
              setDraft({ ...next, revision: draft.revision });
              setDirty(true);
              setError(undefined);
            }}
          />
          <PageSave
            dirty={dirty}
            saving={saving}
            blocked={
              dirty &&
              problems.length > 0 &&
              `還有 ${problems.length} 個問題待處理。`
            }
            error={error}
            onSave={save}
          />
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
