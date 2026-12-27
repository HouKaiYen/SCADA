import { useState, type FormEvent, type ReactNode } from 'react';

/** 把目前的設定存檔；`children` 顯示操作結果。 */
export function VersionSaveForm({
  busy,
  onSave,
  children,
}: {
  busy: boolean;
  /** 存檔成功後呼叫 `onSaved` 清空欄位 */
  onSave: (name: string, note: string, onSaved: () => void) => void;
  children?: ReactNode;
}) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');

  function save(event: FormEvent) {
    event.preventDefault();
    onSave(name, note, () => {
      setName('');
      setNote('');
    });
  }

  return (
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
      {children}
    </section>
  );
}
