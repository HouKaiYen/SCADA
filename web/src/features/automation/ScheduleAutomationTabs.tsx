import { useState } from 'react';
import { PreviewSchedules } from '../schedules/PreviewSchedules';
import { AutomationRules } from './AutomationRules';
import './automation.css';

type Tab = 'schedules' | 'rules';

const readTab = (): Tab =>
  new URLSearchParams(window.location.search).get('view') === 'rules'
    ? 'rules'
    : 'schedules';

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
      </div>
      {tab === 'schedules' ? (
        <PreviewSchedules detail={editing} editing={editing} />
      ) : (
        <AutomationRules editing={editing} />
      )}
    </div>
  );
}
