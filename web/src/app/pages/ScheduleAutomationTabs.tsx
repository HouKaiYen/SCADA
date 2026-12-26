import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { sessionQuery } from '@/features/auth';
import { Schedules } from '@/features/schedules';
import { AutomationRules } from '@/features/automation';
import { ControlConflicts, SwitchHistory } from '@/features/operation-log';
import { ControlGroups } from '@/features/virtual-buttons';
import { SegmentedTabs } from '@/shared/ui';

type Tab = 'schedules' | 'rules' | 'groups' | 'conflicts';

/** 控制群組不在切換列，選取時切換列沒有選項亮起 */
const views: readonly { value: Tab; label: string }[] = [
  { value: 'schedules', label: '排程' },
  { value: 'rules', label: '連動' },
  { value: 'conflicts', label: '控制衝突' },
];

const tabOf = (view: string | null): Tab =>
  view === 'rules' || view === 'groups' || view === 'conflicts'
    ? view
    : 'schedules';

/** ⑤ 與監控區：排程與連動分為兩頁。 */
export function ScheduleAutomationTabs({ editing }: { editing: boolean }) {
  const [search, setSearch] = useSearchParams();
  // 訪客只看得到排程：連動、控制群組與衝突檢視需要登入
  const visitor = useQuery(sessionQuery).data?.visitor === true;
  const tab = visitor ? 'schedules' : tabOf(search.get('view'));
  const open = (next: Tab, rule?: string) =>
    setSearch(
      (current) => {
        const query = new URLSearchParams(current);
        if (next !== 'schedules') query.set('view', next);
        else query.delete('view');
        if (rule) query.set('rule', rule);
        else query.delete('rule');
        return query;
      },
      { replace: true },
    );
  return (
    <div className="automation-tabs">
      <div className="automation-tabs__head">
        <SegmentedTabs
          label="排程與連動"
          options={views}
          value={tab}
          onChange={(next) => open(next)}
        />
        {/* 控制群組是排程與連動共用的資源，不與它們並列，放在右側 */}
        <button
          type="button"
          className="automation-tabs__groups"
          aria-pressed={tab === 'groups'}
          onClick={() => open(tab === 'groups' ? 'schedules' : 'groups')}
        >
          控制群組
        </button>
      </div>
      {tab === 'schedules' ? (
        <Schedules mode={editing ? 'full' : 'time'} />
      ) : tab === 'rules' ? (
        <AutomationRules
          editing={editing}
          history={<SwitchHistory />}
          initialRuleId={search.get('rule') ?? undefined}
        />
      ) : tab === 'groups' ? (
        <ControlGroups editing={editing} />
      ) : (
        <ControlConflicts />
      )}
    </div>
  );
}
