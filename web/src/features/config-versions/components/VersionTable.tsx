import type { ConfigVersion } from '../api/config-versions';
import { savedTime } from '../model/saved-time';

/** 存檔清單與各份存檔的操作。 */
export function VersionTable({
  versions,
  busy,
  onRestore,
  onExport,
  onRemove,
}: {
  versions: readonly ConfigVersion[];
  busy: boolean;
  onRestore: (version: ConfigVersion) => void;
  onExport: (version: ConfigVersion) => void;
  onRemove: (version: ConfigVersion) => void;
}) {
  if (versions.length === 0) return <p>還沒有存檔。</p>;
  return (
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
          {versions.map((version) => (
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
              <td>{savedTime(version.savedAt)}</td>
              <td>
                <button
                  type="button"
                  disabled={busy || !version.compatible}
                  onClick={() => onRestore(version)}
                >
                  還原成這份設定
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onExport(version)}
                >
                  匯出專案檔…
                </button>
                {version.kind === 'manual' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRemove(version)}
                  >
                    刪除
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>每次還原前會自動存檔，只保留最近 20 份；手動存檔不會自動刪除。</p>
    </>
  );
}
