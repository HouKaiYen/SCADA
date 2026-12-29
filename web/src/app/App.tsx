import '@/shared/styles/common.css';
import './component-styles';
import { Suspense } from 'react';
import {
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  Link,
  Navigate,
  RouterProvider,
  createBrowserRouter,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';
import {
  InitialPasswordForm,
  LoginForm,
  forgetSession,
  handleUnauthorized,
  sessionQuery,
  type Session,
} from '@/features/auth';
import { loginUrl, onUnauthorized } from '@/shared/api';
import { loginRealtime, queryClient } from './app-clients';
import { lazyPage } from './lazy-page';
import { LoadingBlock } from '@/shared/ui';
import { PublicEntry } from './pages/login/PublicEntry';
import { appRoutes } from './app-routes';
import { entryTarget, products } from './products';
import { redirectTarget } from './route-table';
import '@/shared/styles/tokens.css';
import '@/shared/styles/base.css';
import './layout.css';

const Workspace = lazyPage(async () => (await import('./Workspace')).Workspace);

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

const router = createBrowserRouter(
  appRoutes({
    entry: <Entry />,
    login: <Login />,
    'change-password': <ChangePassword />,
    workspace: (
      <Suspense fallback={<LoadingBlock what="登入資訊" minHeight={240} />}>
        <Workspace />
      </Suspense>
    ),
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
