import { useState } from 'react';
import { saveFailure } from '@/shared/api';
import { confirmAction } from '@/shared/ui';
import {
  deleteRateVersion,
  saveRateVersion,
  type TariffPlanRates,
} from '../api/tariff-rates';
import { useDirtyReport } from '../hooks/use-dirty-report';
import { versionAt } from '../model/rate-periods';
import type { RateTable } from '../model/tariff-fields';
import { draftOf, RateHead, RateVersionForm } from './RateVersionForm';
import { slashDate } from './TariffParts';

/** 一個方案的生效版本與單價；一次只編輯一個版本。 */
export function RatePlanCard({
  table,
  plan,
  reload,
  onDirtyChange,
}: {
  table: RateTable;
  plan: TariffPlanRates;
  reload: () => Promise<unknown>;
  /** 正在填寫版本 */
  onDirtyChange: (dirty: boolean) => void;
}) {
  const current = versionAt(plan.versions, new Date());
  const [selectedId, setSelectedId] = useState<string>();
  const [draft, setDraft] = useState<ReturnType<typeof draftOf>>();
  const [problem, setProblem] = useState('');
  useDirtyReport(draft !== undefined, onDirtyChange);
  const selected = plan.versions.find(({ id }) => id === selectedId) ?? current;

  async function remove(versionId: string, date: string) {
    if (
      !(await confirmAction({
        action: '刪除',
        message: `確定刪除「${table.title}」${date} 起的費率？能源管理的試算會立即改用其他版本。`,
        danger: true,
      }))
    )
      return;
    setProblem('');
    try {
      await deleteRateVersion(plan.id, versionId, plan.revision);
    } catch (error) {
      setProblem(saveFailure(error));
    }
    await reload();
  }

  return (
    <section className="panel rates__card" aria-label={table.title}>
      <div className="rates__head">
        <h3>{table.title}</h3>
        {!draft && (
          <button
            type="button"
            onClick={() => setDraft(draftOf(current, false))}
          >
            新增版本
          </button>
        )}
      </div>
      {draft ? (
        <RateVersionForm
          key={draft.versionId ?? 'new'}
          table={table}
          initial={draft}
          revision={plan.revision}
          save={async (input, versionId) => {
            try {
              await saveRateVersion(plan.id, input, versionId);
              setSelectedId(versionId);
            } finally {
              // 失敗時也重新讀取：他人已修改時取得最新的修訂號
              await reload();
            }
          }}
          close={() => setDraft(undefined)}
        />
      ) : (
        <>
          <ul className="rates__versions">
            {[...plan.versions].reverse().map((version) => {
              const date = slashDate(version.effectiveFrom);
              return (
                <li key={version.id}>
                  <button
                    type="button"
                    className="rates__version"
                    aria-pressed={version === selected}
                    onClick={() => setSelectedId(version.id)}
                  >
                    {date} 起
                  </button>
                  {version === current && (
                    <span className="rates__current">目前採用</span>
                  )}
                  <button
                    type="button"
                    aria-label={`修改 ${date} 版本`}
                    onClick={() => setDraft(draftOf(version, true))}
                  >
                    修改
                  </button>
                  <button
                    type="button"
                    aria-label={`刪除 ${date} 版本`}
                    disabled={plan.versions.length === 1}
                    onClick={() => void remove(version.id, date)}
                  >
                    刪除
                  </button>
                </li>
              );
            })}
          </ul>
          <table className="rates__table">
            <RateHead table={table} />
            <tbody>
              {table.rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">
                    {row.label}
                    <small>{row.unit}</small>
                  </th>
                  {row.items.map((item, column) => (
                    <td key={item ?? column}>
                      {item ? selected.rates[item] : '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {problem && <p role="alert">{problem}</p>}
        </>
      )}
    </section>
  );
}
