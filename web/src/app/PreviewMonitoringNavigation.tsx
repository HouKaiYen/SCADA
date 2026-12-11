import { isConfigured } from '../features/subsystems/preview-subsystems';
import { orderedSubsystems } from '../features/subsystems/subsystem-order';

const monitoringLinks = [
  { path: '/monitoring/alarms', label: '即時警報' },
  { path: '/monitoring/alarms/history', label: '警報歷史' },
  { path: '/monitoring/schedules', label: '排程與連動' },
  { path: '/monitoring/operation-log', label: '操作紀錄' },
  { path: '/monitoring/reliability', label: '可靠度分析' },
];

export function PreviewMonitoringNavigation({ path }: { path: string }) {
  const configured = orderedSubsystems().filter(({ id }) => isConfigured(id));

  return (
    <nav className="monitoring-bar" aria-label="監控導覽">
      <section aria-labelledby="monitoring-subsystems">
        <h2 id="monitoring-subsystems">子系統</h2>
        {configured.length === 0 && <p>此案場尚未配置子系統。</p>}
        {configured.map(({ id, name }) => {
          const href = `/monitoring/subsystems/${id}`;
          return (
            <a
              key={id}
              href={href}
              aria-current={
                path === href || path.startsWith(`${href}/`)
                  ? 'page'
                  : undefined
              }
            >
              {name}
            </a>
          );
        })}
      </section>
      <section aria-labelledby="monitoring-operations">
        <h2 id="monitoring-operations">警報、排程與分析</h2>
        {monitoringLinks.map(({ path: href, label }) => (
          <a
            key={href}
            href={href}
            aria-current={path === href ? 'page' : undefined}
          >
            {label}
          </a>
        ))}
      </section>
    </nav>
  );
}
