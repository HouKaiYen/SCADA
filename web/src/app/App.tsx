import '@/shared/styles/common.css';
import {
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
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
  SessionExpiry,
  forgetIdentityData,
  forgetSession,
  handleUnauthorized,
  sessionQuery,
  setCurrentActor,
  signOut,
  useLiveSession,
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
import { appRoutes } from './app-routes';
import { entryTarget, products } from './products';
import { redirectTarget, routeAccess } from './route-table';
import { WorkspaceLayout } from './WorkspaceLayout';
import '@/shared/styles/tokens.css';
import '@/shared/styles/base.css';
import './layout.css';

const queryClient = createQueryClient();
const realtime = createRealtimeConnection();
/** 登入頁的訪客警報通知使用獨立連線，切到監控畫面時不必等前一條連線停止。 */
const loginRealtime = createRealtimeConnection();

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
        // 不沿用訪客看到的（已過濾的）資料
        forgetSession(client);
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
      <PublicEntry connection={loginRealtime} />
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
      voluntary={!session.data.passwordChangeRecommended}
      onDone={async () => {
        forgetSession(queryClient);
        // 更換初始密碼會一併登出；其他帳號更換後保留目前登入
        const current = await queryClient.fetchQuery({
          ...sessionQuery,
          staleTime: 0,
        });
        navigate(
          current && !current.visitor
            ? redirectTarget(search.get('redirect'), homeOf(current))
            : '/login?changed=1',
          { replace: true },
        );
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
  // 確認已登出時回登入頁並帶回原網址。
  const realtimeDown = ['reconnecting', 'disconnected'].includes(
    useRealtimeStatus(realtime),
  );
  const session = useLiveSession(realtimeDown);
  const signedIn = session.data ?? null;
  const path = location.pathname.replace(/\/$/, '') || '/';
  // 登入到期當下已開著的頁面保留顯示；之後換頁進工程區要先重新登入。
  const [openedPath, setOpenedPath] = useState<string | null>(null);
  if (signedIn && !signedIn.viewOnly && openedPath !== path)
    setOpenedPath(path);
  if (signedIn?.viewOnly && openedPath !== null && openedPath !== path)
    setOpenedPath(null);
  const [relogin, setRelogin] = useState(false);
  // 路徑列的標題依子系統是否啟用決定，載入完成時要重新計算
  const site = useQuery({ ...siteQuery, enabled: signedIn !== null });

  useEffect(() => {
    setCurrentActor(signedIn);
  }, [signedIn]);

  // 登入後建立單一即時連線，登出或過期時關閉；身分改變（含轉為訪客）時重新連線
  const visitor = signedIn?.visitor === true;
  const identity = visitor ? '#visitor' : signedIn?.username;
  const previousIdentity = useRef(identity);
  useEffect(() => {
    // 換了身分就不沿用前一位的資料
    if (previousIdentity.current && previousIdentity.current !== identity)
      forgetIdentityData(queryClient);
    previousIdentity.current = identity;
    if (!identity) return;
    void realtime.start();
    return () => void realtime.stop();
  }, [identity]);
  // 開放範圍改變時伺服器中斷訪客連線；接回後重新讀取身分與畫面資料
  useEffect(() => {
    if (visitor)
      return realtime.onReconnected(() => void queryClient.invalidateQueries());
  }, [visitor]);

  if (session.isPending)
    return <LoadingBlock what="登入資訊" minHeight={240} />;
  // 背景重讀失敗（例如短暫斷網）時保留畫面，不換成錯誤訊息。
  if (session.isError && session.data === undefined)
    return (
      <LoadError
        what="登入資訊"
        error={session.error}
        onRetry={() => void session.refetch()}
      />
    );

  const access = routeAccess(location.pathname, signedIn, openedPath);
  if (access === 'login') return <Navigate to={loginUrl(location)} replace />;
  if (access === 'public' || !signedIn) return <PublicIcons />;

  const engineering =
    path === '/engineering' || path.startsWith('/engineering/');
  const page = matches.at(-1);
  const handle = page?.handle as PageHandle | undefined;
  const title =
    access === 'forbidden'
      ? '無工程區權限'
      : access === 'relogin'
        ? '請重新登入'
        : pageTitle(handle, page?.params ?? {}, site.data !== undefined);

  return (
    <RealtimeProvider connection={realtime}>
      <WorkspaceLayout
        title={title}
        engineering={engineering}
        overview={path === '/monitoring'}
        canEngineer={signedIn.canEngineer}
        visitor={visitor}
        user={
          visitor
            ? signedIn.roleLabel
            : `${signedIn.username}（${signedIn.roleLabel}）`
        }
        status={<RealtimeStatusNotice connection={realtime} />}
        onLogout={async () => {
          await signOut();
          forgetSession(queryClient);
          navigate('/login', { replace: true });
        }}
      >
        {!visitor && (
          <SessionExpiry
            session={signedIn}
            open={relogin}
            onOpenChange={setRelogin}
            onRefresh={() =>
              void session.refetch().then(({ data }) => {
                // 工作階段已結束（例如帳號移除或伺服器重新啟動）：比照登入過期處理。
                if (data === null) forgetSession(queryClient);
              })
            }
            onSignedIn={(user) => {
              // 換了帳號時不沿用前一位的資料。
              if (user.toLowerCase() !== signedIn.username.toLowerCase())
                forgetSession(queryClient);
              else
                void session
                  .refetch()
                  .then(() => queryClient.invalidateQueries());
            }}
          />
        )}
        {access === 'relogin' ? (
          <>
            <p>進入工程區前請重新登入。</p>
            <p>
              <button type="button" onClick={() => setRelogin(true)}>
                重新登入
              </button>
            </p>
            <Link to="/monitoring">返回監控總覽</Link>
          </>
        ) : access === 'forbidden' ? (
          <Link to="/monitoring">返回監控總覽</Link>
        ) : (
          <SiteConfigGate>
            {/* 通訊位址不對操作員公開，只有工程人員載入通訊設定 */}
            {signedIn.canEngineer ? (
              <CommunicationGate passive={signedIn.viewOnly}>
                <EquipmentGate passive={signedIn.viewOnly}>
                  <Outlet />
                </EquipmentGate>
              </CommunicationGate>
            ) : (
              <Outlet />
            )}
          </SiteConfigGate>
        )}
      </WorkspaceLayout>
    </RealtimeProvider>
  );
}

const router = createBrowserRouter(
  appRoutes({
    entry: <Entry />,
    login: <Login />,
    'change-password': <ChangePassword />,
    workspace: <Workspace />,
  }),
);

// 工作階段過期（任何請求回 401）：清除快取並回登入頁，登入後返回原網址；
// 有未儲存的變更時，離開確認會先詢問。
onUnauthorized(() =>
  handleUnauthorized(
    queryClient,
    () => void router.navigate(loginUrl(window.location)),
  ),
);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
