import { useState } from 'react';
import { Schedules } from '@/features/schedules/Schedules';
import { AutomationRules } from '@/features/automation/AutomationRules';
import { ConflictDemo } from '@/features/automation/ConflictDemo';
import '@/features/automation/automation.css';

type Tab = 'schedules' | 'rules' | 'conflicts';

const readTab = (): Tab => {
  const view = new URLSearchParams(window.location.search).get('view');
  return view === 'rules' || view === 'conflicts' ? view : 'schedules';
};

/** ⑥ 與監控區：排程與連動分為兩頁。 */
export function ScheduleAutomationTabs({ editing }: { editing: boolean }) {
  const [tab, setTab] = useState(readTab);
  const open = (next: Tab) => {
    const url = new URL(window.location.href);
    if (next !== 'schedules') url.searchParams.set('view', next);
    else url.searchParams.delete('view');
    window.history.replaceState(window.history.state, '', url);
    setTab(next);
  };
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
