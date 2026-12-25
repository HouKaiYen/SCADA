import type { siteInfo } from '@/features/equipment';
import type { filterOptions, ScheduleFilter } from '../model/schedule-filter';

/** 依子系統與頁面篩選清單。 */
export function ScheduleFilters({
  site,
  options,
  filter,
  onChange,
  shownCount,
  totalCount,
}: {
  site: ReturnType<typeof siteInfo>;
  options: ReturnType<typeof filterOptions>;
  filter: ScheduleFilter;
  onChange: (next: ScheduleFilter) => void;
  shownCount: number;
  totalCount: number;
}) {
  return (
    <div className="schedule-list__filters">
      <label>
        子系統
        <select
          value={filter.subsystemId ?? ''}
          onChange={(event) =>
            onChange({
              ...filter,
              subsystemId: event.target.value || undefined,
            })
          }
        >
          <option value="">全部</option>
          {options.subsystems.map((id) => (
            <option key={id} value={id}>
              {site.subsystemName(id)}
            </option>
          ))}
        </select>
      </label>
      <label>
        頁面
        <select
          value={filter.pageId ?? ''}
          onChange={(event) =>
            onChange({ ...filter, pageId: event.target.value || undefined })
          }
        >
          <option value="">全部</option>
          {options.pages.map((id) => (
            <option key={id} value={id}>
              {site.pageName(id)}
            </option>
          ))}
        </select>
      </label>
      <small>
        {shownCount} / {totalCount} 筆
      </small>
    </div>
  );
}
