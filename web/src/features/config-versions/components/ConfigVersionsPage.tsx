import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { configVersionsQuery, projectFileUrl } from '../api/config-versions';
import { useProjectImport } from '../hooks/use-project-import';
import { useVersionActions } from '../hooks/use-version-actions';
import { ProjectExportForm, ProjectImportForm } from './ProjectPasswordForm';
import { VersionSaveForm } from './VersionSaveForm';
import { VersionTable } from './VersionTable';
import './config-versions.css';

/** 設定存檔與還原：做到一個階段存檔一次，之後可以整份還原。 */
export function ConfigVersionsPage() {
  // 退回後全部資料重新載入，本頁也會重新掛載，結果訊息放在瀏覽紀錄狀態中保留
  const { state } = useLocation() as { state: { restored?: string } | null };
  const versions = useQuery(configVersionsQuery);
  const {
    perform,
    busy,
    notice,
    setNotice,
    problem,
    exporting,
    setExporting,
    save,
    download,
    restore,
    remove,
  } = useVersionActions();
  const { locked, importFile, cancel } = useProjectImport(perform, setNotice);

  if (!versions.data)
    return versions.isError ? (
      <LoadError
        what="設定存檔"
        error={versions.error}
        onRetry={() => void versions.refetch()}
      />
    ) : (
      <LoadingBlock what="設定存檔" minHeight={200} />
    );

  const message =
    notice || (state?.restored ? `已還原成「${state.restored}」。` : '');

  return (
    <div className="versions">
      <VersionSaveForm busy={busy} onSave={save}>
        {message && !problem && <p role="status">{message}</p>}
        {problem && <p role="alert">{problem}</p>}
      </VersionSaveForm>
      {exporting && (
        <ProjectExportForm
          key={exporting.id}
          versionName={exporting.name}
          plainUrl={projectFileUrl(exporting.id)}
          busy={busy}
          onDownload={(password) => download(exporting, password)}
          onClose={() => setExporting(undefined)}
        />
      )}
      {locked && (
        <ProjectImportForm
          fileName={locked.file.name}
          problem={locked.problem}
          busy={busy}
          onImport={(password) => importFile(locked.file, { password })}
          onSkip={() => importFile(locked.file, { withoutPasswords: true })}
          onClose={cancel}
        />
      )}
      <section className="panel" aria-labelledby="version-list">
        <div className="versions__head">
          <h2 id="version-list">存檔清單</h2>
          <label className="file-button">
            匯入專案檔…
            <input
              type="file"
              accept=".zip,application/zip"
              disabled={busy}
              onChange={(event) => {
                const picked = event.target.files?.[0];
                event.target.value = '';
                if (picked) importFile(picked);
              }}
            />
          </label>
        </div>
        <VersionTable
          versions={versions.data}
          busy={busy}
          onRestore={restore}
          onExport={setExporting}
          onRemove={remove}
        />
        <p>
          搬到另一台電腦：先存檔並按「匯出專案檔…」，到另一台電腦按「匯入專案檔…」，再對匯入的存檔按「還原成這份設定」套用。專案檔包含設備、點位、圖控與平面圖；匯出時設定專案檔密碼，攝影機密碼也會加密帶過去。帳號、角色權限、授權與歷史資料不在內，須在另一台電腦重新設定。
        </p>
      </section>
    </div>
  );
}
