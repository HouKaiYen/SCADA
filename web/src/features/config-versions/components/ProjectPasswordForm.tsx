import { useState, type FormEvent } from 'react';

const minLength = 8;

/** 下載含攝影機密碼的專案檔前，設定專案檔密碼。 */
export function ProjectExportForm({
  versionName,
  plainUrl,
  busy,
  onDownload,
  onClose,
}: {
  versionName: string;
  /** 不含攝影機密碼的下載位址 */
  plainUrl: string;
  busy: boolean;
  onDownload: (password: string) => void;
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [problem, setProblem] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    const found =
      password.length < minLength
        ? `專案檔密碼至少 ${minLength} 個字元`
        : password !== again
          ? '兩次輸入的密碼不同'
          : '';
    setProblem(found);
    if (!found) onDownload(password);
  }

  return (
    <section className="panel" aria-label="下載專案檔">
      <h2>下載「{versionName}」</h2>
      <p>
        設定專案檔密碼後，攝影機密碼會加密放進檔案，匯入時輸入同一組密碼即可直接使用。請把密碼與檔案分開保管。不含密碼的檔案，還原後須重新輸入攝影機密碼。
      </p>
      <form className="versions__form" onSubmit={submit}>
        <label>
          專案檔密碼
          <input
            type="password"
            autoComplete="new-password"
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label>
          再輸入一次
          <input
            type="password"
            autoComplete="new-password"
            maxLength={128}
            value={again}
            onChange={(event) => setAgain(event.target.value)}
          />
        </label>
        <button type="submit" className="primary" disabled={busy}>
          下載（含攝影機密碼）
        </button>
        <a className="versions__download" href={plainUrl} download>
          下載（不含攝影機密碼）
        </a>
        <button type="button" onClick={onClose}>
          取消
        </button>
      </form>
      {problem && <p role="alert">{problem}</p>}
    </section>
  );
}

/** 匯入的專案檔含攝影機密碼時，輸入專案檔密碼或選擇不帶密碼。 */
export function ProjectImportForm({
  fileName,
  problem,
  busy,
  onImport,
  onSkip,
  onClose,
}: {
  fileName: string;
  problem: string;
  busy: boolean;
  onImport: (password: string) => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  return (
    <section className="panel" aria-label="匯入專案檔">
      <h2>匯入「{fileName}」</h2>
      <p role="alert">{problem}</p>
      <form
        className="versions__form"
        onSubmit={(event) => {
          event.preventDefault();
          if (password) onImport(password);
        }}
      >
        <label>
          專案檔密碼
          <input
            type="password"
            autoComplete="off"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button type="submit" className="primary" disabled={busy || !password}>
          匯入
        </button>
        <button type="button" disabled={busy} onClick={onSkip}>
          忘記密碼，不帶攝影機密碼匯入
        </button>
        <button type="button" onClick={onClose}>
          取消
        </button>
      </form>
    </section>
  );
}
