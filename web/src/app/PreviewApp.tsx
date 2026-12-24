import {
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import {
  Link,
  Navigate,
  Outlet,
  RouterProvider,
  createBrowserRouter,
  useLocation,
  useMatches,
  useNavigate,
  useSearchParams,
} from 'react-router';
import {
  InitialPasswordForm,
  LoginForm,
  sessionQuery,
  setCurrentActor,
  signOut,
  type Session,
} from '@/features/auth';
import { createQueryClient, loginUrl, onUnauthorized } from '@/shared/api';
import {
  RealtimeProvider,
  RealtimeStatusNotice,
  createRealtimeConnection,
  useRealtimeStatus,
} from '@/shared/realtime';
import { CommunicationGate } from '@/features/communication';
import { EquipmentGate } from '@/features/equipment';
import { SiteConfigGate, siteQuery } from '@/features/site';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { EquipmentIconGallery } from './pages/gallery/EquipmentIconGallery';
import { PublicEntry } from './pages/login/PublicEntry';
import { pageTitle, type PageHandle } from './page-title';
import { previewRoutes } from './preview-routes';
import { entryTarget, products } from './products';
import { redirectTarget, routeAccess } from './route-table';
import { PreviewWorkspace } from './PreviewWorkspace';
import '@/shared/styles/preview.css';
import './preview-layout.css';

const queryClient = createQueryClient();
const realtime = createRealtimeConnection();

/** 登入後的預設頁：可進工程區者到工程區，其餘到監控總覽。 */
const homeOf = (session: Session | null) =>
  session?.canEngineer ? '/engineering' : '/monitoring';

/** 首頁：依產品登記表，只有一項時直接進入。 */
function Entry() {
  const target = entryTarget(products);
  if (target.kind === 'redirect') return <Navigate to={target.path} replace />;
  return (
    <main className="login">
      <div className="entry-cards">
        {target.products.map((product) => (
          <Link
            key={product.id}
            className="panel login-panel"
            to={product.path}
          >
            <span className="brand">{product.name}</span>
            <p>{product.description}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}

function Login() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [search] = useSearchParams();
  const redirect = search.get('redirect');
  return (
    <LoginForm
      notice={
        search.get('changed') ? '密碼已更換，請以新密碼登入。' : undefined
      }
      onSignedIn={async () => {
        const session = await client.fetchQuery({
          ...sessionQuery,
          staleTime: 0,
        });
        const target = redirectTarget(redirect, homeOf(session));
        navigate(
          session?.passwordChangeRecommended
            ? `/change-password?redirect=${encodeURIComponent(target)}`
            : target,
          { replace: true },
        );
      }}
    >
      <PublicEntry />
    </LoginForm>
  );
}

/** 仍使用初始密碼時，登入後先到這裡；更換後須以新密碼重新登入。 */
function ChangePassword() {
  const navigate = useNavigate();
  const location = useLocation();
  const [search] = useSearchParams();
  const session = useQuery(sessionQuery);
  if (session.isPending) return <LoadingBlock what="登入資訊" />;
  if (!session.data) return <Navigate to={loginUrl(location)} replace />;
  return (
    <InitialPasswordForm
      onDone={() => {
        queryClient.clear();
        navigate('/login?changed=1', { replace: true });
      }}
      onLater={() =>
        navigate(redirectTarget(search.get('redirect'), homeOf(session.data)), {
          replace: true,
        })
      }
    />
  );
}

/** 未登入時的圖例頁 */
function PublicIcons() {
  return (
    <main className="content">
      <p>
        <Link to="/login">登入 SCADA</Link>
      </p>
      <h1>設備與狀態圖例</h1>
      <EquipmentIconGallery />
    </main>
  );
}

/** 監控區與工程區的共同版面：依伺服器回傳的身分檢查權限，頁面標題取自路由。 */
function Workspace() {
  const location = useLocation();
  const navigate = useNavigate();
  const matches = useMatches();
  // 即時連線中斷時，伺服器可能已重新啟動而使工作階段失效（連線重試會一直收到 401），
  // 因此每 10 秒重新查詢身分；確認已登出時回登入頁並帶回原網址。
  const realtimeDown = ['reconnecting', 'disconnected'].includes(
    useRealtimeStatus(realtime),
  );
  const session = useQuery({
    ...sessionQuery,
    refetchInterval: realtimeDown ? 10_000 : false,
  });
  const signedIn = session.data ?? null;
  // 路徑列的標題依子系統是否啟用決定，載入完成時要重新計算
  const site = useQuery({ ...siteQuery, enabled: signedIn !== null });

  useEffect(() => {
    setCurrentActor(signedIn);
  }, [signedIn]);

  // 登入後建立單一即時連線，登出或過期時關閉
  const username = signedIn?.username;
  useEffect(() => {
    if (!username) return;
    void realtime.start();
    return () => void realtime.stop();
  }, [username]);

  if (session.isPending)
    return <LoadingBlock what="登入資訊" minHeight={240} />;
  if (session.isError)
    return (
      <LoadError
        what="登入資訊"
        error={session.error}
        onRetry={() => void session.refetch()}
      />
    );

  const access = routeAccess(location.pathname, signedIn);
  if (access === 'login') return <Navigate to={loginUrl(location)} replace />;
  if (access === 'public' || !signedIn) return <PublicIcons />;

  const path = location.pathname.replace(/\/$/, '') || '/';
  const engineering =
    path === '/engineering' || path.startsWith('/engineering/');
  const page = matches.at(-1);
  const handle = page?.handle as PageHandle | undefined;
  const title =
    access === 'forbidden'
      ? '無工程區權限'
      : pageTitle(handle, page?.params ?? {}, site.data !== undefined);

  return (
    <RealtimeProvider connection={realtime}>
      <PreviewWorkspace
        title={title}
        engineering={engineering}
        overview={path === '/monitoring'}
        canEngineer={signedIn.canEngineer}
        user={`${signedIn.username}（${signedIn.roleLabel}）`}
        status={<RealtimeStatusNotice connection={realtime} />}
        onLogout={async () => {
          await signOut();
          queryClient.clear();
          navigate('/login', { replace: true });
        }}
      >
        {access === 'forbidden' ? (
          <Link to="/monitoring">返回監控總覽</Link>
        ) : (
          <SiteConfigGate>
            {/* 通訊位址不對操作員公開，只有工程人員載入通訊設定 */}
            {signedIn.canEngineer ? (
              <CommunicationGate>
                <EquipmentGate>
                  <Outlet />
                </EquipmentGate>
              </CommunicationGate>
            ) : (
              <Outlet />
            )}
          </SiteConfigGate>
        )}
      </PreviewWorkspace>
    </RealtimeProvider>
  );
}

const router = createBrowserRouter(
  previewRoutes({
    entry: <Entry />,
    login: <Login />,
    'change-password': <ChangePassword />,
    workspace: <Workspace />,
  }),
);

// 工作階段過期（任何請求回 401）：清除快取並回登入頁，登入後返回原網址；
// 有未儲存的變更時，離開確認會先詢問。
onUnauthorized(() => {
  queryClient.clear();
  void router.navigate(loginUrl(window.location));
});

export function PreviewApp() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
