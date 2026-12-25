import { useEffect, useId, useRef, useState } from 'react';
import { allMessages } from '@/shared/api';
import {
  applyPointTable,
  previewPointTable,
  type PointTablePreview,
} from '../api/point-table-source';

/** 一句話說明會新增與修改的數量；沒有變更時為 undefined。 */
function summaryOf({ equipment, newAddresses }: PointTablePreview) {
  const points = equipment.flatMap((item) => item.points);
  const added = [
    [equipment.filter((item) => item.added).length, '台設備'] as const,
    [points.filter((point) => point.added).length, '個點位'] as const,
  ].flatMap(([count, unit]) => (count ? [`${count} ${unit}`] : []));
  const changed = points.filter((point) => !point.added).length;
  const parts = [
    ...(added.length ? [`新增 ${added.join('、')}`] : []),
    ...(changed ? [`修改 ${changed} 個點位`] : []),
    ...(newAddresses ? [`新建 ${newAddresses} 個通訊位址`] : []),
  ];
  return parts.length ? `${parts.join('，')}。` : undefined;
}

/** 選檔後先預覽，確認沒有問題才整批套用。 */
export function PointTableDialog({
  onImported,
  onCancel,
}: {
  onImported: (message: string) => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [fileName, setFileName] = useState<string>();
  const [preview, setPreview] = useState<PointTablePreview>();
  const [rejected, setRejected] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  /** 送出期間鎖住按鈕；失敗時預覽作廢，須重新選檔。 */
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setRejected([]);
    try {
      await work();
    } catch (error) {
      setPreview(undefined);
      setRejected(allMessages(error).map(({ message }) => message));
    } finally {
      setBusy(false);
    }
  }

  const pick = (file: File) =>
    run(async () => {
      setFileName(file.name);
      setPreview(undefined);
      setPreview(await previewPointTable(file));
    });

  const summary = preview && summaryOf(preview);
  const problems = [
    ...(preview?.problems.map(({ row, message }) =>
      row === null || message.startsWith(`第 ${row} 列`)
        ? message
        : `第 ${row} 列：${message}`,
    ) ?? []),
    ...rejected,
  ];
  const ready = preview !== undefined && !problems.length && !!summary;

  return (
    <dialog
      ref={dialog}
      className="icon-dialog point-table-dialog"
      aria-labelledby={titleId}
      onClose={onCancel}
    >
      <form
        className="icon-dialog-body"
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready || busy) return;
          void run(async () => {
            await applyPointTable(preview.id);
            onImported(`已匯入點表：${summary}`);
          });
        }}
      >
        <header className="icon-dialog-head">
          <h3 id={titleId}>匯入點表</h3>
        </header>
        <p className="hint">
          建議先「下載點表」，在 Excel 修改或加列後再匯入（.xlsx 或
          .csv）。空白的格子保留原設定，沒有列出的點位不變，也不會刪除點位。
        </p>
        <div className="point-table-file">
          <label className="file-button">
            選擇點表…
            <input
              type="file"
              accept=".xlsx,.csv"
              disabled={busy}
              onChange={(event) => {
                const picked = event.target.files?.[0];
                // 清掉選取，修正後選同一個檔案才會再觸發
                event.target.value = '';
                if (picked) void pick(picked);
              }}
            />
          </label>
          <span>{fileName}</span>
        </div>

        {busy && <p role="status">處理中…</p>}
        {problems.length > 0 && (
          <div role="alert">
            <p>有 {problems.length} 個問題，修正後重新選擇檔案：</p>
            <ul className="import-problems point-table-list">
              {problems.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </div>
        )}
        {preview && !problems.length && (
          <>
            <p role="status">
              {summary ?? '點表與目前的設定相同，沒有需要套用的變更。'}
            </p>
            <div className="point-table-list">
              {preview.equipment.map((item, index) => (
                <section key={index}>
                  <h4>
                    {item.added && <span className="status">新設備</span>}
                    {item.name}
                    <small>
                      {[item.subsystem, item.page].filter(Boolean).join('／')}
                    </small>
                  </h4>
                  <ul>
                    {item.points.map((point, at) => (
                      <li key={at}>
                        <strong>{point.point}</strong>
                        <span>
                          {point.added
                            ? '新增'
                            : `修改${point.changes.join('、')}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}

        <div className="connection-actions">
          <button className="primary" disabled={!ready || busy}>
            套用
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            取消
          </button>
        </div>
      </form>
    </dialog>
  );
}
