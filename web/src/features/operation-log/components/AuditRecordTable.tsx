import { useQuery } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import {
  ExportButton,
  exportSheet,
  type ExportColumn,
  type ExportContent,
  type ExportContext,
} from '@/features/record-export';
import { DateTimeField } from '@/shared/date-fields';
import type { AuditPage } from '../api/audit-source';
import {
  auditLimit,
  type AuditEntry,
  type AuditFilter,
} from '../model/audit-records';
import './audit-records.css';

type Draft = { from: string; to: string; actor: string; choice: string };
const emptyDraft: Draft = { from: '', to: '', actor: '', choice: '' };

type Props = {
  /** 第三個篩選欄的名稱與選項（登入類為動作，設定變更類為操作） */
  readonly choiceLabel: string;
  readonly choices: readonly { value: string; label: string }[];
  /** 匯出欄位；欄名同時是表頭 */
  readonly columns: readonly ExportColumn<AuditEntry>[];
  readonly content: ExportContent;
  readonly title: string;
  readonly loadAll: (
    filter: AuditFilter,
    choice: string,
    context: ExportContext,
  ) => Promise<readonly AuditEntry[]>;
  readonly rows: (entry: AuditEntry) => readonly React.ReactNode[];
  readonly load: (filter: AuditFilter, choice: string) => Promise<AuditPage>;
  readonly queryName: string;
};

export function AuditRecordTable({
  choiceLabel,
  choices,
  columns,
  content,
  title,
  loadAll,
  rows,
  load,
  queryName,
}: Props) {
  const id = useId();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [applied, setApplied] = useState<Draft>(emptyDraft);
  const query = useQuery({
    queryKey: ['audit', queryName, applied],
    queryFn: () =>
      load(
        {
          from: applied.from,
          to: applied.to,
          actor: applied.actor,
        },
        applied.choice,
      ),
  });
  const set = (next: Partial<Draft>) => setDraft({ ...draft, ...next });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setApplied(draft);
  };
  const data = query.data?.entries ?? [];
  const truncated = query.data?.truncated === true;
  const headers = columns.map((column) => column.name);

  return (
    <div className="audit-records">
      <form className="filter-bar" onSubmit={submit}>
        <span className="rule-field">
          <label htmlFor={`${id}-from`}>從</label>
          <DateTimeField
            id={`${id}-from`}
            label="從"
            value={draft.from}
            onChange={(from) => set({ from })}
          />
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-to`}>到（不含）</label>
          <DateTimeField
            id={`${id}-to`}
            label="到"
            value={draft.to}
            onChange={(to) => set({ to })}
          />
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-actor`}>帳號</label>
          <input
            id={`${id}-actor`}
            type="search"
            value={draft.actor}
            onChange={(event) => set({ actor: event.target.value })}
          />
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-choice`}>{choiceLabel}</label>
          <select
            id={`${id}-choice`}
            value={draft.choice}
            onChange={(event) => set({ choice: event.target.value })}
          >
            <option value="">全部</option>
            {choices.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </span>
        <button type="submit">查詢</button>
        <button
          type="button"
          onClick={() => {
            setDraft(emptyDraft);
            setApplied(emptyDraft);
          }}
        >
          清除條件
        </button>
        <ExportButton
          content={content}
          empty={query.isSuccess && data.length === 0 && !truncated}
          load={async (context) => [
            exportSheet(
              title,
              columns,
              await loadAll(
                { from: applied.from, to: applied.to, actor: applied.actor },
                applied.choice,
                context,
              ),
            ),
          ]}
        />
      </form>
      {query.isError ? (
        <p role="alert" className="audit-records__error">
          無法讀取紀錄，請確認已登入且具工程人員權限後再試。
        </p>
      ) : (
        <p className="operation-log__count" aria-live="polite">
          {query.isPending ? '讀取中…' : `共 ${data.length} 筆`}
          {truncated && (
            <span className="audit-records__limit">
              {`已顯示最新 ${auditLimit} 筆，請縮小時間範圍`}
            </span>
          )}
        </p>
      )}
      <div className="list-scroll">
        <table className="operation-log__table audit-records__table">
          <thead>
            <tr>
              {headers.map((header) => (
                <th key={header} scope="col">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((entry) => (
              <tr key={entry.id}>
                {rows(entry).map((cell, index) => (
                  <td key={headers[index]} data-label={headers[index]}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
            {query.isSuccess && data.length === 0 && (
              <tr>
                <td colSpan={headers.length}>沒有符合條件的紀錄。</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
