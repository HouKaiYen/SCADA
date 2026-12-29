import { useQuery } from '@tanstack/react-query';
import { Suspense, useEffect, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useMatches,
  useNavigate,
} from 'react-router';
import { RunStatusNotice } from '@/features/licensing';
import {
  SessionExpiry,
  forgetIdentityData,
  forgetSession,
  setCurrentActor,
  signOut,
  useLiveSession,
} from '@/features/auth';
import { loginUrl } from '@/shared/api';
import {
  RealtimeProvider,
  RealtimeStatusNotice,
  useRealtimeStatus,
} from '@/shared/realtime';
import { CommunicationGate } from '@/features/communication';
import { EquipmentGate } from '@/features/equipment';
import { SiteConfigGate, siteQuery } from '@/features/site';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { queryClient, realtime } from './app-clients';
import { lazyPage } from './lazy-page';
import { pageTitle, type PageHandle } from './page-title';
import { needsEngineeringData, routeAccess } from './route-table';
import { WorkspaceLayout } from './WorkspaceLayout';

const EquipmentIconGallery = lazyPage(
  async () =>
    (await import('./pages/gallery/EquipmentIconGallery')).EquipmentIconGallery,
);

/** 頁面程式下載期間佔住內容區；換頁時沿用原畫面，下載完才切換 */
const pageLoading = <LoadingBlock what="頁面" minHeight={240} />;

function PageOutlet() {
  return (
    <Suspense fallback={pageLoading}>
      <Outlet />
    </Suspense>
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
      <Suspense fallback={pageLoading}>
        <EquipmentIconGallery />
      </Suspense>
    </main>
  );
}

/** 監控區與工程區的共同版面：依伺服器回傳的身分檢查權限，頁面標題取自路由。 */
export function Workspace() {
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
        siteName={site.data?.name ?? ''}
        engineering={engineering}
        overview={path === '/monitoring'}
        canEngineer={signedIn.canEngineer}
        visitor={visitor}
        user={
          visitor
            ? signedIn.roleLabel
            : `${signedIn.username}（${signedIn.roleLabel}）`
        }
        status={
          <>
            {!visitor && <RunStatusNotice />}
            <RealtimeStatusNotice connection={realtime} />
          </>
        }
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
            {/* 通訊位址不對操作員公開，只有工程人員在需要的頁面載入通訊設定與完整設備 */}
            {signedIn.canEngineer ? (
              <CommunicationGate
                needed={needsEngineeringData(path)}
                passive={signedIn.viewOnly}
              >
                <EquipmentGate
                  needed={needsEngineeringData(path)}
                  passive={signedIn.viewOnly}
                >
                  <PageOutlet />
                </EquipmentGate>
              </CommunicationGate>
            ) : (
              <PageOutlet />
            )}
          </SiteConfigGate>
        )}
      </WorkspaceLayout>
    </RealtimeProvider>
  );
}
