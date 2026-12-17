import { useState } from 'react';
import {
  Link,
  Navigate,
  Outlet,
  RouterProvider,
  createBrowserRouter,
  useLocation,
  useMatches,
  useNavigate,
} from 'react-router';
import { PreviewLogin, isPreviewRole, type PreviewRole } from '@/features/auth';
import { EquipmentIconGallery } from './pages/gallery/EquipmentIconGallery';
import { previewRoutes, type PageHandle } from './preview-routes';
import { routeAccess } from './route-table';
import { PreviewWorkspace } from './PreviewWorkspace';
import '@/shared/styles/preview.css';
import './preview-layout.css';

const sessionKey = 'scada-preview-role';
const readRole = () => sessionStorage.getItem(sessionKey);

function Entry() {
  const role = readRole();
  return (
    <main className="login">
      <div className="entry-cards">
        <section className="panel login-panel">
          <span className="brand">SCADA</span>
          <h1>案場監控與工程管理</h1>
          <p>介面預覽 · 示範案場</p>
          <Link className="primary" to={role ? '/monitoring' : '/login'}>
            進入 SCADA
          </Link>
        </section>
        <Link className="panel overview-entry" to="/property">
          <h2>物業管理</h2>
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </main>
  );
}

function Property() {
  return (
    <main className="login">
      <section className="panel login-panel">
        <h1>物業管理</h1>
        <p>選購模組 · 此預覽案場尚未啟用</p>
        <Link to="/">返回首頁</Link>
      </section>
    </main>
  );
}

function Login() {
  const navigate = useNavigate();
  return (
    <PreviewLogin
      onLogin={(selected: PreviewRole) => {
        sessionStorage.setItem(sessionKey, selected);
        navigate(selected === 'engineer' ? '/engineering' : '/monitoring');
      }}
    />
  );
}

/** 未登入時的圖例頁 */
function PublicIcons() {
  return (
    <main className="content">
      <p>
        <Link to="/">SCADA 預覽入口</Link>
      </p>
      <h1>設備與狀態圖例</h1>
      <EquipmentIconGallery />
    </main>
  );
}

/** 監控區與工程區的共同版面：依示範角色檢查權限，頁面標題取自路由。 */
function Workspace() {
  const location = useLocation();
  const navigate = useNavigate();
  const matches = useMatches();
  const [role, setRole] = useState(readRole);
  const access = routeAccess(location.pathname, role);
  if (access === 'login') return <Navigate to="/login" replace />;
  if (access === 'public') return <PublicIcons />;

  const path = location.pathname.replace(/\/$/, '') || '/';
  const engineering =
    path === '/engineering' || path.startsWith('/engineering/');
  const page = matches.at(-1);
  const handle = page?.handle as PageHandle | undefined;
  const title =
    access === 'forbidden'
      ? '無工程區權限'
      : typeof handle?.title === 'function'
        ? handle.title(page?.params ?? {})
        : (handle?.title ?? '');

  return (
    <PreviewWorkspace
      title={title}
      engineering={engineering}
      overview={path === '/monitoring'}
      canEngineer={isPreviewRole(role) && role === 'engineer'}
      onLogout={() => {
        sessionStorage.removeItem(sessionKey);
        setRole(null);
        navigate('/');
      }}
    >
      {access === 'forbidden' ? (
        <Link to="/monitoring">返回監控總覽</Link>
      ) : (
        <Outlet />
      )}
    </PreviewWorkspace>
  );
}

const router = createBrowserRouter(
  previewRoutes({
    entry: <Entry />,
    property: <Property />,
    login: <Login />,
    workspace: <Workspace />,
  }),
);

export function PreviewApp() {
  return <RouterProvider router={router} />;
}
