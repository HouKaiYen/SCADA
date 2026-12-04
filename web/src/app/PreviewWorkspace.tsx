import type { ReactNode } from 'react';

export function PreviewWorkspace({
  title,
  engineering,
  overview,
  canEngineer,
  onLogout,
  children,
}: {
  title: string;
  engineering: boolean;
  overview: boolean;
  canEngineer: boolean;
  onLogout: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <header className="topbar">
        <a className="brand" href="/">
          SCADA
        </a>
        <span>示範案場 · {engineering ? '工程區' : '監控區'}</span>
        {overview && canEngineer && <a href="/engineering">工程工作區</a>}
        <button onClick={onLogout}>登出</button>
      </header>
      <div className={overview ? undefined : 'workspace'}>
        {!overview && (
          <nav className="workspace-nav" aria-label="工作區導覽">
            <a href="/monitoring">監控總覽</a>
            <a href="/monitoring/alarms">即時警報</a>
            <a href="/monitoring/alarms/history">警報歷史</a>
            <a href="/monitoring/schedules">排程設定</a>
            <a href="/icons">設備與狀態圖例</a>
            {canEngineer && <a href="/engineering">工程工作區</a>}
          </nav>
        )}
        <main className="content">
          <h1>{title}</h1>
          {children}
        </main>
      </div>
    </>
  );
}
