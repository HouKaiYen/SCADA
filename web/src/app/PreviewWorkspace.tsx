import type { ReactNode } from 'react';
import { PreviewMonitoringNavigation } from './PreviewMonitoringNavigation';

export function PreviewWorkspace({
  title,
  path,
  engineering,
  overview,
  canEngineer,
  onLogout,
  children,
}: {
  title: string;
  path: string;
  engineering: boolean;
  overview: boolean;
  canEngineer: boolean;
  onLogout: () => void;
  children: ReactNode;
}) {
  const showMonitoringBar = !overview && !engineering;
  const isGraphic = path.startsWith('/monitoring/subsystems/');
  const isLightingGraphic = path === '/monitoring/subsystems/lighting';
  const shellClassName = [
    'workspace-shell',
    isGraphic && 'workspace-shell--graphic',
    isLightingGraphic && 'workspace-shell--lighting',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={shellClassName}>
      <header className="workspace-header">
        <div className="topbar">
          <a className="brand" href="/">
            SCADA
          </a>
          <span>示範案場 · {engineering ? '工程區' : '監控區'}</span>
          <button onClick={onLogout}>登出</button>
        </div>
        <nav className="workspace-nav" aria-label="工作區導覽">
          <a href="/monitoring" aria-current={overview ? 'page' : undefined}>
            監控總覽
          </a>
          <a href="/icons">設備與狀態圖例</a>
          {canEngineer && (
            <a
              href="/engineering"
              aria-current={path === '/engineering' ? 'page' : undefined}
            >
              工程工作區
            </a>
          )}
        </nav>
        {showMonitoringBar && <PreviewMonitoringNavigation path={path} />}
      </header>
      <main className="content">
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  );
}
