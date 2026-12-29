import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  canViewReliability,
  canViewSubsystem,
  sessionQuery,
} from '@/features/auth';
import { siteQuery } from '@/features/site';
import { isConfigured, orderedSubsystems } from '@/features/subsystems';

import { linkShown } from './route-table';
import { monitoringMenuId } from './use-monitoring-menu';

const monitoringGroups = [
  {
    id: 'alarms',
    label: '警報',
    links: [
      { href: '/monitoring/alarms', label: '即時警報' },
      { href: '/monitoring/alarms/history', label: '警報歷史' },
    ],
  },
  {
    id: 'operations',
    label: '操作與紀錄',
    links: [
      { href: '/monitoring/schedules', label: '排程與連動' },
      { href: '/monitoring/records', label: '紀錄' },
      { href: '/monitoring/reports', label: '報表' },
    ],
  },
  {
    id: 'system',
    label: '系統監測',
    links: [
      { href: '/monitoring/communication', label: '通訊狀態' },
      { href: '/monitoring/reliability', label: '可靠度分析' },
    ],
  },
];

/** 依工作目的分組，沿用案場配置與使用者的存取權限。 */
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
  const subsystemLinks = site
    ? orderedSubsystems()
        .filter(({ id }) => isConfigured(id) && canViewSubsystem(session, id))
        .map(({ id, name }) => ({
          href: `/monitoring/subsystems/${id}`,
          label: name,
        }))
    : [];
  const groups = [
    ...(site
      ? [{ id: 'subsystems', label: '子系統', links: subsystemLinks }]
      : []),
    ...monitoringGroups.map(({ id, label, links }) => ({
      id,
      label,
      links: links.filter(({ href }) =>
        href === '/monitoring/reliability'
          ? canViewReliability(session)
          : linkShown(session, href),
      ),
    })),
  ].filter(({ id, links }) => id === 'subsystems' || links.length > 0);

  return (
    <nav
      id={monitoringMenuId}
      className="monitoring-menu"
      aria-label="監控導覽"
      // 收合時保留在畫面結構裡，才能播放滑動效果
      inert={collapsed}
    >
      <div className="monitoring-menu__list">
        {groups.map(({ id, label, links }) => (
          <section key={id} aria-labelledby={`monitoring-${id}`}>
            <h2 id={`monitoring-${id}`}>{label}</h2>
            {links.length === 0 ? (
              <p>此案場尚未配置子系統。</p>
            ) : (
              <ul className="monitoring-menu__items">
                {links.map(({ href, label: linkLabel }) => (
                  <li key={href}>
                    <Link
                      to={href}
                      aria-current={
                        path === href ||
                        (id === 'subsystems' && path.startsWith(`${href}/`))
                          ? 'page'
                          : undefined
                      }
                    >
                      {session?.visitor && href === '/monitoring/schedules'
                        ? '排程'
                        : linkLabel}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </nav>
  );
}
