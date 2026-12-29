import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  AlarmBell,
  AlarmMonitor,
  AlarmStateNotice,
  AutoJumpSwitch,
} from '@/features/alarms';
import { loginUrl } from '@/shared/api';
import { PageBarSlotContext, PageSaveBar, PageSaveProvider } from '@/shared/ui';
import { MonitoringNavigation } from './MonitoringNavigation';
import { isEngineeringWorkspace, showsAlarmNotice } from './alarm-notice-pages';
import { monitoringMenuId, useMonitoringMenu } from './use-monitoring-menu';

type Crumb = { label: string; href?: string };
type UiStyle = 'airy' | 'compact';

const stylePreference = 'scada-ui-style';

function getUiStyle(): UiStyle {
  try {
    return localStorage.getItem(stylePreference) === 'compact'
      ? 'compact'
      : 'airy';
  } catch {
    return 'airy';
  }
}

function WorkspaceStylePicker() {
  const [style, setStyle] = useState(getUiStyle);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.uiStyle = style;
    return () => {
      delete root.dataset.uiStyle;
    };
  }, [style]);

  return (
    <label className="workspace-style">
      <span aria-hidden="true">風格</span>
      <select
        aria-label="介面風格"
        value={style}
        onChange={({ currentTarget }) => {
          const next = currentTarget.value === 'compact' ? 'compact' : 'airy';
          setStyle(next);
          try {
            localStorage.setItem(stylePreference, next);
          } catch {
            // 禁止儲存時仍可切換目前畫面。
          }
        }}
      >
        <option value="airy">清爽</option>
        <option value="compact">緊湊</option>
      </select>
    </label>
  );
}

/** 頁面所在位置：區域 › 區域首頁 › 目前頁面。 */
function breadcrumbs(
  path: string,
  title: string,
  engineering: boolean,
): Crumb[] {
  const area = engineering ? '工程區' : '監控區';
  const home = engineering
    ? { label: '工程建置流程', href: '/engineering' }
    : { label: '監控總覽', href: '/monitoring' };
  const atHome = path === home.href;
  return atHome
    ? [{ label: area }, { label: title }]
    : [{ label: area }, home, { label: title }];
}

export function WorkspaceLayout({
  title,
  siteName,
  engineering,
  overview,
  canEngineer,
  visitor = false,
  user,
  status,
  onLogout,
  children,
}: {
  title: string;
  /** 案場名稱；未設定時為空字串 */
  siteName: string;
  engineering: boolean;
  overview: boolean;
  canEngineer: boolean;
  /** 免登入查看：不顯示帳號與登出，改提供登入 */
  visitor?: boolean;
  /** 目前登入者，例如「admin（管理員）」 */
  user: string;
  /** 即時連線狀態提示 */
  status?: ReactNode;
  onLogout: () => void;
  children: ReactNode;
}) {
  const location = useLocation();
  const [search] = useSearchParams();
  const path = location.pathname.replace(/\/$/, '') || '/';
  const header = useRef<HTMLElement>(null);
  const [pageBarSlot, setPageBarSlot] = useState<HTMLElement | null>(null);
  const menu = useMonitoringMenu();
  const hasMonitoringMenu = !overview && !engineering && path !== '/icons';
  const monitoring = overview || path.startsWith('/monitoring');
  // 能源管理與電梯為可捲動的卡片頁，不套用平面圖的單頁版面
  const isGraphic =
    path.startsWith('/monitoring/subsystems/') &&
    !/^\/monitoring\/subsystems\/(energy|elevator)/.test(path);
  const isLightingGraphic = path === '/monitoring/subsystems/lighting';
  const shellClassName = [
    'workspace-shell',
    isGraphic && 'workspace-shell--graphic',
    isLightingGraphic && 'workspace-shell--lighting',
  ]
    .filter(Boolean)
    .join(' ');
  const crumbs = breadcrumbs(path, title, engineering);
  // 由監控總覽的自動跳頁切換過來
  const fromAlarm = search.get('from') === 'alarm';

  // 讓固定於頁首下方的元件取得實際頁首高度
  useEffect(() => {
    const element = header.current;
    if (!element) return;
    const update = () =>
      document.documentElement.style.setProperty(
        '--header-height',
        `${element.getBoundingClientRect().height}px`,
      );
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <PageSaveProvider>
      <div className={shellClassName}>
        <header className="workspace-header" ref={header}>
          <div className="topbar">
            <Link className="brand" to="/">
              SCADA
            </Link>
            <nav className="workspace-nav" aria-label="工作區導覽">
              <Link
                to="/monitoring"
                aria-current={overview ? 'page' : undefined}
              >
                監控總覽
              </Link>
              <Link
                to="/icons"
                aria-current={path === '/icons' ? 'page' : undefined}
              >
                設備與狀態圖例
              </Link>
              {canEngineer && (
                <Link
                  to="/engineering"
                  aria-current={
                    isEngineeringWorkspace(path) ? 'page' : undefined
                  }
                >
                  工程工作區
                </Link>
              )}
              {canEngineer && (
                <Link
                  to="/engineering/device-files"
                  aria-current={
                    path === '/engineering/device-files' ? 'page' : undefined
                  }
                >
                  設定檔編輯器
                </Link>
              )}
              {canEngineer && (
                <Link
                  to="/engineering/system"
                  aria-current={
                    /^\/engineering\/system(\/|$)/.test(path)
                      ? 'page'
                      : undefined
                  }
                >
                  系統設定
                </Link>
              )}
            </nav>
            {showsAlarmNotice(path) && <AlarmBell />}
            <WorkspaceStylePicker />
            <span className="topbar-site">
              {siteName && `${siteName} · `}
              {engineering ? '工程區' : '監控區'}
            </span>
            <span className="topbar-user">{user}</span>
            {visitor ? (
              <Link to={loginUrl(location)}>登入</Link>
            ) : (
              <>
                <Link
                  to={`/change-password?redirect=${encodeURIComponent(location.pathname + location.search)}`}
                >
                  換密碼
                </Link>
                <button onClick={onLogout}>登出</button>
              </>
            )}
          </div>
          <nav className="page-bar" aria-label="目前位置">
            {hasMonitoringMenu && (
              <button
                type="button"
                className="page-bar__menu"
                aria-expanded={!menu.collapsed}
                aria-controls={monitoringMenuId}
                aria-label="選單"
                title={menu.collapsed ? '展開選單' : '收合選單'}
                onClick={menu.toggle}
              >
                <span aria-hidden="true">☰</span>
              </button>
            )}
            <ol>
              {crumbs.map((crumb, index) => {
                const last = index === crumbs.length - 1;
                return (
                  <li key={`${crumb.label}-${index}`}>
                    {last ? (
                      <h1 aria-current="page">{crumb.label}</h1>
                    ) : crumb.href ? (
                      <Link to={crumb.href}>{crumb.label}</Link>
                    ) : (
                      <span>{crumb.label}</span>
                    )}
                  </li>
                );
              })}
            </ol>
            {fromAlarm && (
              <Link className="page-bar__back" to="/monitoring">
                ← 返回監控總覽
              </Link>
            )}
            <div className="page-bar__extra" ref={setPageBarSlot} />
            {/* 放在這一列的空位，出現與消失都不推動內容 */}
            <div className="page-bar__notices">
              {status}
              {monitoring && <AlarmStateNotice />}
            </div>
            <PageSaveBar />
            {/* 監控區每一頁常駐 */}
            {monitoring && <AutoJumpSwitch onOverview={overview} />}
          </nav>
        </header>
        {showsAlarmNotice(path) && <AlarmMonitor />}
        <div className="workspace-body">
          {hasMonitoringMenu && (
            <MonitoringNavigation path={path} collapsed={menu.collapsed} />
          )}
          <main className="content">
            <PageBarSlotContext.Provider value={pageBarSlot}>
              {children}
            </PageBarSlotContext.Provider>
          </main>
        </div>
      </div>
    </PageSaveProvider>
  );
}
