import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { allMessages } from '@/shared/api';
import { confirmAction, LoadError, LoadingBlock } from '@/shared/ui';
import {
  configVersionsQuery,
  deleteConfigVersion,
  downloadProjectFile,
  importProjectFile,
  projectFileUrl,
  restoreConfigVersion,
  saveConfigVersion,
  type ConfigVersion,
  type ImportPasswords,
} from '../api/config-versions';
import { ProjectExportForm, ProjectImportForm } from './ProjectPasswordForm';
import './config-versions.css';

const timeOf = (value: string) =>
  new Date(value).toLocaleString('zh-TW', { hour12: false });

/** 設定存檔與還原：做到一個階段存檔一次，之後可以整份還原。 */
export function ConfigVersionsPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  // 退回後全部資料重新載入，本頁也會重新掛載，結果訊息放在瀏覽紀錄狀態中保留
  const { state } = useLocation() as { state: { restored?: string } | null };
  const versions = useQuery(configVersionsQuery);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [exporting, setExporting] = useState<ConfigVersion>();
  /** 等待輸入專案檔密碼的檔案 */
  const [locked, setLocked] = useState<{ file: File; problem: string }>();

  const change = useMutation({
    mutationFn: async ({
      run,
    }: {
      run: () => Promise<unknown>;
      done: () => Promise<void> | void;
    }) => run(),
    onMutate: () => {
      setNotice('');
      setProblem('');
    },
    onSuccess: (_result, { done }) => done(),
    onError: (error) =>
      setProblem(
        allMessages(error)
          .map((item) => item.message)
          .join('；'),
      ),
    onSettled: () =>
      client.invalidateQueries({ queryKey: configVersionsQuery.queryKey }),
  });

  function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setProblem('名稱不可空白');
      return;
    }
    change.mutate({
      run: () => saveConfigVersion(name.trim(), note.trim()),
      done: () => {
        setNotice(`已儲存「${name.trim()}」。`);
        setName('');
        setNote('');
      },
    });
  }

  function importFile(file: File, passwords?: ImportPasswords) {
    let name: string | undefined;
    change.mutate({
      run: async () => {
        try {
          name = await importProjectFile(file, passwords);
          setLocked(undefined);
        } catch (error) {
          const needed = allMessages(error).find(
            ({ path }) => path === 'password',
          );
          setLocked(needed && { file, problem: needed.message });
          if (!needed) throw error;
        }
      },
      done: () => {
        if (name !== undefined)
          setNotice(
            `已匯入「${name}」。目前的設定沒有改變，要套用請按「還原成這份設定」。`,
          );
      },
    });
  }

  function download(version: ConfigVersion, password: string) {
    change.mutate({
      run: () => downloadProjectFile(version, password),
      done: () => {
        setExporting(undefined);
        setNotice(`已下載「${version.name}」的專案檔。`);
      },
    });
  }

  async function restore(version: ConfigVersion) {
    const accepted = await confirmAction({
      action: '還原',
      message:
        `確定還原成「${version.name}」（${timeOf(version.savedAt)}）？\n\n` +
        '整個案場的工程設定會換成這份存檔，所有人立即套用，還沒儲存的修改會放棄。\n' +
        '這份存檔沒有的點位會移除，它們的歷史讀值也會一併刪除，之後無法復原。\n' +
        '目前的設定會先自動存檔，還原錯了可以再換回來。',
      danger: true,
    });
    if (!accepted) return;
    change.mutate({
      run: () => restoreConfigVersion(version.id),
      done: async () => {
        await navigate('.', {
          replace: true,
          state: { restored: version.name },
        });
        // 各頁的資料全部重新載入
        await client.resetQueries();
      },
    });
  }

  async function remove(version: ConfigVersion) {
    const accepted = await confirmAction({
      action: '刪除',
      message: `確定刪除存檔「${version.name}」？目前的設定不受影響。`,
      danger: true,
    });
    if (!accepted) return;
    change.mutate({
      run: () => deleteConfigVersion(version.id),
      done: () => setNotice(`已刪除「${version.name}」。`),
    });
  }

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
  const busy = change.isPending;

  return (
    <div className="versions">
      <section className="panel" aria-labelledby="version-save">
        <h2 id="version-save">把目前的設定存檔</h2>
        <p>
          做到一個階段就存檔一次，之後改錯了可以整份還原，也可以匯出成專案檔搬到另一台電腦。包含頁面、通訊、設備點位、警報、圖控、攝影機、排程連動與能源設定；不含帳號角色、授權、歷史讀值與事件。
        </p>
        <form className="versions__form" onSubmit={save}>
          <label>
            名稱
            <input
              value={name}
              maxLength={100}
              placeholder="例如：通訊與設備完成"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            說明（選填）
            <input
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <button type="submit" disabled={busy}>
            存檔
          </button>
        </form>
        {message && !problem && <p role="status">{message}</p>}
        {problem && <p role="alert">{problem}</p>}
      </section>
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
          onClose={() => setLocked(undefined)}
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
        {versions.data.length === 0 ? (
          <p>還沒有存檔。</p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>名稱</th>
                  <th>類型</th>
                  <th>儲存者</th>
                  <th>時間</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {versions.data.map((version) => (
                  <tr key={version.id}>
                    <td>
                      {version.name}
                      {version.note && <small>{version.note}</small>}
                      {!version.compatible && (
                        <small>由不同版本的軟體儲存，無法還原</small>
                      )}
                    </td>
                    <td>{version.kind === 'auto' ? '自動' : '手動'}</td>
                    <td>{version.savedBy}</td>
                    <td>{timeOf(version.savedAt)}</td>
                    <td>
                      <button
                        type="button"
                        disabled={busy || !version.compatible}
                        onClick={() => restore(version)}
                      >
                        還原成這份設定
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setExporting(version)}
                      >
                        匯出專案檔…
                      </button>
                      {version.kind === 'manual' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => remove(version)}
                        >
                          刪除
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              每次還原前會自動存檔，只保留最近 20 份；手動存檔不會自動刪除。
            </p>
          </>
        )}
        <p>
          搬到另一台電腦：先存檔並按「匯出專案檔…」，到另一台電腦按「匯入專案檔…」，再對匯入的存檔按「還原成這份設定」套用。專案檔包含設備、點位、圖控與平面圖；匯出時設定專案檔密碼，攝影機密碼也會加密帶過去。帳號、角色權限、授權與歷史資料不在內，須在另一台電腦重新設定。
        </p>
      </section>
    </div>
  );
}
