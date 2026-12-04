import { PreviewAlarms } from '../features/alarms/PreviewAlarms';
import { PreviewSubsystemList } from '../features/subsystems/PreviewSubsystemList';

export function PreviewOverview() {
  return (
    <div className="overview">
      <PreviewSubsystemList />
      <PreviewAlarms view="summary" />
      <section className="panel">
        <h2>警報歷史</h2>
        <p>今日 08:16 · 照明控制器通訊暫停</p>
        <p>
          <span className="status" data-state="正常">
            已恢復
          </span>
        </p>
        <a href="/monitoring/alarms/history">查看完整歷史</a>
      </section>
      <section className="panel">
        <h2>排程設定</h2>
        <p>查看照明與設備的排程。</p>
        <a href="/monitoring/schedules">查看排程</a>
      </section>
    </div>
  );
}
