import { useState } from 'react';
import { saveFailure } from '@/shared/api';
import { siteInfo } from '@/features/equipment';
import { confirmAction, LoadError, Toast } from '@/shared/ui';
import type { TemplateLibrary } from '../hooks/use-template-library';
import { builtInTemplates } from '../model/built-in-templates';
import type { DeviceTemplate } from '../model/device-template';
import { downloadTemplate } from '../model/device-template-file';
import type { OwnTemplate } from '../model/template-library';
import { TemplateFileButton } from './TemplateFileButton';

/** 設定檔清單：內建的可複製與下載，自己匯入的可編輯、下載與刪除。 */
export function TemplateList({
  library,
  onNew,
  onCopy,
  onEdit,
}: {
  library: TemplateLibrary;
  onNew: () => void;
  onCopy: (template: DeviceTemplate) => void;
  onEdit: (template: OwnTemplate) => void;
}) {
  const site = siteInfo();
  const { own, query } = library;
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');

  async function attempt(work: () => Promise<string>) {
    setMessage('');
    setProblem('');
    try {
      setMessage(await work());
    } catch (error) {
      setProblem(saveFailure(error));
      void query.refetch();
    }
  }
  const pick = (file: File) =>
    attempt(
      async () =>
        `已匯入「${(await library.importFile(file)).name}」，② 新增通訊模組與匯入設備時可直接選用。`,
    );
  async function remove(template: OwnTemplate) {
    const confirmed = await confirmAction({
      action: '刪除',
      message: `確定刪除設定檔「${template.name}」？已經建好的設備不受影響。`,
      danger: true,
    });
    if (!confirmed) return;
    await attempt(async () => {
      await library.remove(template);
      return `已刪除「${template.name}」。`;
    });
  }

  const cells = (template: DeviceTemplate, source: string) => (
    <>
      <th scope="row">{template.name}</th>
      <td>{source}</td>
      <td>{template.protocol === 'bacnet' ? 'BACnet/IP' : 'Modbus'}</td>
      <td>{site.subsystemName(template.subsystemId)}</td>
      <td>{template.loops}</td>
    </>
  );
  const downloadButton = (template: DeviceTemplate) => (
    <button type="button" onClick={() => downloadTemplate(template)}>
      下載檔案
    </button>
  );

  return (
    <section className="panel" aria-label="設備設定檔">
      <div className="communication-toolbar">
        <p className="hint">
          一個型號一個設定檔，不含 IP 與 Unit ID。內建的會隨軟體更新增加；
          自己匯入的存在這套系統裡，每台電腦登入都能選用。
        </p>
        <div className="row-actions">
          <button type="button" onClick={onNew}>
            開新檔
          </button>
          <TemplateFileButton
            label="匯入設定檔…"
            onPick={(file) => void pick(file)}
          />
        </div>
      </div>
      {problem && (
        <p className="field-error" role="alert">
          {problem}
        </p>
      )}
      {message && (
        <Toast key={message} title={message} onClose={() => setMessage('')} />
      )}
      {query.isError && (
        <LoadError
          what="自己匯入的設定檔"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      )}
      <div className="table-scroll">
        <table className="template-list">
          <thead>
            <tr>
              <th scope="col">型號</th>
              <th scope="col">來源</th>
              <th scope="col">協定</th>
              <th scope="col">子系統</th>
              <th scope="col">迴路數</th>
              <th scope="col">
                <span className="visually-hidden">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {own.map((template) => (
              <tr key={template.id}>
                {cells(template, '自己匯入的')}
                <td>
                  <div className="row-actions">
                    <button type="button" onClick={() => onEdit(template)}>
                      編輯
                    </button>
                    {downloadButton(template)}
                    <button type="button" onClick={() => void remove(template)}>
                      刪除
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {builtInTemplates.map((template) => (
              <tr key={template.id}>
                {cells(template, '內建')}
                <td>
                  <div className="row-actions">
                    <button type="button" onClick={() => onCopy(template)}>
                      複製一份修改
                    </button>
                    {downloadButton(template)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
