import { useState, type FormEvent } from 'react';
import { allMessages, ValidationError, saveFailure } from '@/shared/api';
import type { RateVersionInput } from '../api/tariff-rates';
import type { RateVersion } from '../model/rate-periods';
import { fieldLabel, rateFields, type RateTable } from '../model/tariff-fields';

type Draft = {
  /** 修改既有版本時的識別碼 */
  readonly versionId?: string;
  readonly effectiveFrom: string;
  readonly rates: Readonly<Record<string, string>>;
};

/** 新增時帶入目前單價與空白日期；修改時帶入該版本。 */
export const draftOf = (version: RateVersion, edit: boolean): Draft => ({
  versionId: edit ? version.id : undefined,
  effectiveFrom: edit ? version.effectiveFrom : '',
  rates: Object.fromEntries(
    Object.entries(version.rates).map(([item, value]) => [item, String(value)]),
  ),
});

function problemsOf(table: RateTable, draft: Draft) {
  const problems = draft.effectiveFrom ? [] : ['請填寫生效日期'];
  for (const { item, label } of rateFields(table)) {
    const text = draft.rates[item].trim();
    const value = Number(text);
    if (!text || !Number.isFinite(value)) problems.push(`${label}：請填寫單價`);
    else if (value < 0) problems.push(`${label}：單價不可為負`);
  }
  return problems;
}

/** 伺服器的欄位訊息換成畫面上的欄位名稱。 */
function serverProblems(table: RateTable, error: unknown) {
  if (!(error instanceof ValidationError)) return [saveFailure(error)];
  const labels = new Map(
    rateFields(table).map(({ item, label }) => [`rates.${item}`, label]),
  );
  return allMessages(error).map(({ path, message }) =>
    labels.has(path) ? `${labels.get(path)}：${message}` : message,
  );
}

export function RateVersionForm({
  table,
  initial,
  revision,
  save,
  close,
}: {
  table: RateTable;
  initial: Draft;
  revision: number;
  save: (input: RateVersionInput, versionId?: string) => Promise<unknown>;
  close: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = problemsOf(table, draft);
    setProblems(found);
    if (found.length) return;
    setSaving(true);
    try {
      await save(
        {
          revision,
          effectiveFrom: draft.effectiveFrom,
          rates: Object.fromEntries(
            rateFields(table).map(({ item }) => [
              item,
              Number(draft.rates[item]),
            ]),
          ),
        },
        draft.versionId,
      );
      close();
    } catch (error) {
      setProblems(serverProblems(table, error));
      setSaving(false);
    }
  }

  return (
    <form className="rates__form" noValidate onSubmit={submit}>
      <label className="rates__date">
        生效日期
        <input
          type="date"
          value={draft.effectiveFrom}
          onChange={(event) =>
            setDraft({ ...draft, effectiveFrom: event.target.value })
          }
        />
      </label>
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
                  {item ? (
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      aria-label={fieldLabel(table, row, column)}
                      value={draft.rates[item]}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          rates: {
                            ...draft.rates,
                            [item]: event.target.value,
                          },
                        })
                      }
                    />
                  ) : (
                    '—'
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {problems.length > 0 && (
        <ul role="alert" className="rates__problems">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <div className="rates__actions">
        <button type="submit" className="primary" disabled={saving}>
          儲存版本
        </button>
        <button type="button" onClick={close}>
          取消
        </button>
      </div>
    </form>
  );
}

export function RateHead({ table }: { table: RateTable }) {
  return (
    <thead>
      <tr>
        <th>項目</th>
        {table.columns.map((column) => (
          <th key={column}>{column}</th>
        ))}
      </tr>
    </thead>
  );
}
