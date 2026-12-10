import { PreviewLogin, type PreviewRole } from '../features/auth/PreviewLogin';
import { EquipmentIconGallery } from '../features/graphics/gallery/EquipmentIconGallery';
import { resolvePreviewRoute } from './preview-routes';
import { PreviewWorkspace } from './PreviewWorkspace';
import '../shared/styles/preview.css';
import './preview-layout.css';

const sessionKey = 'scada-preview-role';

export function PreviewApp() {
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  const role = sessionStorage.getItem(sessionKey);
  const signedIn = role === 'operator' || role === 'engineer';
  if (path === '/icons' && !signedIn) {
    return (
      <main className="content">
        <p>
          <a href="/">SCADA 預覽入口</a>
        </p>
        <h1>設備與狀態圖例</h1>
        <EquipmentIconGallery />
      </main>
    );
  }
  if (path === '/') {
    return (
      <main className="login">
        <div className="entry-cards">
          <section className="panel login-panel">
            <span className="brand">SCADA</span>
            <h1>案場監控與工程管理</h1>
            <p>介面預覽 · 示範案場</p>
            <a className="primary" href={role ? '/monitoring' : '/login'}>
              進入 SCADA
            </a>
          </section>
          <a className="panel overview-entry" href="/property">
            <h2>物業管理</h2>
            <span aria-hidden="true">→</span>
          </a>
        </div>
      </main>
    );
  }
  if (path === '/property') {
    return (
      <main className="login">
        <section className="panel login-panel">
          <h1>物業管理</h1>
          <p>選購模組 · 此預覽案場尚未啟用</p>
          <a href="/">返回首頁</a>
        </section>
      </main>
    );
  }
  if (path === '/login' || (role !== 'operator' && role !== 'engineer')) {
    return (
      <PreviewLogin
        onLogin={(selected: PreviewRole) => {
          sessionStorage.setItem(sessionKey, selected);
          window.location.assign(
            selected === 'engineer' ? '/engineering' : '/monitoring',
          );
        }}
      />
    );
  }
  const engineering =
    path === '/engineering' || path.startsWith('/engineering/');
  const current =
    path === '/icons'
      ? { title: '設備與狀態圖例', content: <EquipmentIconGallery /> }
      : engineering && role !== 'engineer'
        ? {
            title: '無工程區權限',
            content: <a href="/monitoring">返回監控總覽</a>,
          }
        : resolvePreviewRoute(path);

  return (
    <PreviewWorkspace
      title={current.title}
      path={path}
      engineering={engineering}
      overview={path === '/monitoring'}
      canEngineer={role === 'engineer'}
      onLogout={() => {
        sessionStorage.removeItem(sessionKey);
        window.location.assign('/');
      }}
    >
      {current.content}
    </PreviewWorkspace>
  );
}
