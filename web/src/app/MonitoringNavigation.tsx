import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  canViewReliability,
  canViewSubsystem,
  sessionQuery,
} from '@/features/auth';
import { siteQuery } from '@/features/site';
import { isConfigured, orderedSubsystems } from '@/features/subsystems';

import { monitoringMenuId } from './use-monitoring-menu';

const monitoringLinks = [
  { path: '/monitoring/alarms', label: '即時警報' },
  { path: '/monitoring/alarms/history', label: '警報歷史' },
  { path: '/monitoring/schedules', label: '排程與連動' },
  { path: '/monitoring/records', label: '紀錄' },
  { path: '/monitoring/reports', label: '報表' },
  { path: '/monitoring/communication', label: '通訊狀態' },
  { path: '/monitoring/reliability', label: '可靠度分析' },
];

/** 監控區左側的直向選單；項目再多也只往下排。 */
export function MonitoringNavigation({
  path,
  collapsed,
}: {
  path: string;
  collapsed: boolean;
}) {
  // 案場配置載入或儲存後重新顯示；順序與啟用狀態由伺服器的案場配置決定
  const { data: site } = useQuery(siteQuery);
  const { data: session } = useQuery(sessionQuery);
  const configured = site
    ? orderedSubsystems().filter(
        ({ id }) => isConfigured(id) && canViewSubsystem(session, id),
      )
    : [];

  return (
    <nav
      id={monitoringMenuId}
      className="monitoring-menu"
      aria-label="監控導覽"
      // 收合時保留在畫面結構裡，才能播放滑動效果
      inert={collapsed}
    >
      <div className="monitoring-menu__list">
        <section aria-labelledby="monitoring-subsystems">
          <h2 id="monitoring-subsystems">子系統</h2>
          {site && configured.length === 0 && <p>此案場尚未配置子系統。</p>}
          {configured.map(({ id, name }) => {
            const href = `/monitoring/subsystems/${id}`;
            return (
              <Link
                key={id}
                to={href}
                aria-current={
                  path === href || path.startsWith(`${href}/`)
                    ? 'page'
                    : undefined
                }
              >
                {name}
              </Link>
            );
          })}
        </section>
        <section aria-labelledby="monitoring-operations">
          <h2 id="monitoring-operations">警報與紀錄</h2>
          {monitoringLinks
            .filter(
              ({ path: href }) =>
                (href !== '/monitoring/reliability' ||
                  canViewReliability(session)) &&
                (!session?.visitor ||
                  (href !== '/monitoring/communication' &&
                    href !== '/monitoring/reports')),
            )
            .map(({ path: href, label }) => (
              <Link
                key={href}
                to={href}
                aria-current={path === href ? 'page' : undefined}
              >
                {session?.visitor && href === '/monitoring/schedules'
                  ? '排程'
                  : label}
              </Link>
            ))}
        </section>
      </div>
    </nav>
  );
}
