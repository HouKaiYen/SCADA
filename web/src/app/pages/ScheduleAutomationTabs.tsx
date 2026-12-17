import { useSearchParams } from 'react-router';
import { Schedules } from '@/features/schedules';
import { AutomationRules } from '@/features/automation';
import { ConflictDemo } from '@/features/automation';

type Tab = 'schedules' | 'rules' | 'conflicts';

const tabOf = (view: string | null): Tab =>
  view === 'rules' || view === 'conflicts' ? view : 'schedules';

/** ⑥ 與監控區：排程與連動分為兩頁。 */
export function ScheduleAutomationTabs({ editing }: { editing: boolean }) {
  const [search, setSearch] = useSearchParams();
  const tab = tabOf(search.get('view'));
  const open = (next: Tab) =>
    setSearch(
      (current) => {
        const query = new URLSearchParams(current);
        if (next !== 'schedules') query.set('view', next);
        else query.delete('view');
        return query;
      },
      { replace: true },
    );
  return (
    <div className="automation-tabs">
      <div
        className="segmented automation-tabs__bar"
        role="group"
        aria-label="排程與連動"
      >
        <button
          type="button"
          aria-pressed={tab === 'schedules'}
          onClick={() => open('schedules')}
        >
          排程
        </button>
        <button
          type="button"
          aria-pressed={tab === 'rules'}
          onClick={() => open('rules')}
        >
          連動
        </button>
        <button
          type="button"
          aria-pressed={tab === 'conflicts'}
          onClick={() => open('conflicts')}
        >
          控制衝突（示範）
        </button>
      </div>
      {tab === 'schedules' ? (
        <Schedules mode={editing ? 'full' : 'time'} />
      ) : tab === 'rules' ? (
        <AutomationRules editing={editing} />
      ) : (
        <ConflictDemo />
      )}
    </div>
  );
}
