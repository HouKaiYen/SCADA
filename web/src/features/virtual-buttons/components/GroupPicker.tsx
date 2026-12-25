import type { siteInfo } from '@/features/equipment';
import { memberKindLabel, type GroupCandidate } from '../model/virtual-button';

export type CandidateFilter = {
  readonly subsystem: string;
  readonly page: string;
  readonly query: string;
};

/** 依子系統、頁面與文字挑選可加入的點位。 */
export function GroupPicker({
  site,
  all,
  chosen,
  filter,
  place,
  onFilterChange,
  onAdd,
}: {
  site: ReturnType<typeof siteInfo>;
  /** 全部可控制點位 */
  all: readonly GroupCandidate[];
  /** 已是成員的點位 */
  chosen: ReadonlySet<string | null>;
  filter: CandidateFilter;
  place: (candidate: GroupCandidate) => string;
  onFilterChange: (next: CandidateFilter) => void;
  onAdd: (items: readonly GroupCandidate[]) => void;
}) {
  const { subsystem, page, query } = filter;
  const candidates = all.filter(
    ({ equipment, point }) =>
      (!subsystem || equipment.subsystemId === subsystem) &&
      (!page || equipment.pageId === page) &&
      `${equipment.name} ${point.pointName}`.includes(query.trim()),
  );
  const pages = subsystem
    ? site.homePagesOf(subsystem as Parameters<typeof site.homePagesOf>[0])
    : site.homePages;
  return (
    <>
      <h3>加入設備</h3>
      <div className="control-groups__filters">
        <select
          aria-label="子系統"
          value={subsystem}
          onChange={(event) => {
            onFilterChange({
              ...filter,
              subsystem: event.target.value,
              page: '',
            });
          }}
        >
          <option value="">全部子系統</option>
          {site.enabledSubsystems.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="頁面"
          value={page}
          onChange={(event) =>
            onFilterChange({ ...filter, page: event.target.value })
          }
        >
          <option value="">全部頁面</option>
          {pages.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <input
          type="search"
          aria-label="搜尋設備或點位"
          placeholder="搜尋設備或點位"
          value={query}
          onChange={(event) =>
            onFilterChange({ ...filter, query: event.target.value })
          }
        />
        <button
          type="button"
          disabled={candidates.every(({ point }) => chosen.has(point.id))}
          onClick={() => onAdd(candidates)}
        >
          全部加入
        </button>
      </div>
      {candidates.length === 0 ? (
        <p className="hint">沒有符合條件的可控制點位。</p>
      ) : (
        <table className="control-groups__table">
          <thead>
            <tr>
              <th scope="col">設備</th>
              <th scope="col">點位</th>
              <th scope="col">種類</th>
              <th scope="col">子系統 · 頁面</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {candidates.map((candidate) => (
              <tr key={candidate.point.id}>
                <td>{candidate.equipment.name}</td>
                <td>{candidate.point.pointName}</td>
                <td>{memberKindLabel[candidate.kind]}</td>
                <td>{place(candidate)}</td>
                <td>
                  {chosen.has(candidate.point.id) ? (
                    <span className="hint">已加入</span>
                  ) : (
                    <button
                      type="button"
                      aria-label={`加入 ${candidate.equipment.name} ${candidate.point.pointName}`}
                      onClick={() => onAdd([candidate])}
                    >
                      加入
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
