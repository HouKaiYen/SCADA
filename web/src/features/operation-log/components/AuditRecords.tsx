import { useQuery } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { DateTimeField } from '@/shared/date-fields';
import {
  loadConfigRecords,
  loadLoginRecords,
  type AuditPage,
} from '../api/audit-source';
import {
  actorText,
  auditLimit,
  browserName,
  configOperations,
  loginAction,
  loginActions,
  operationName,
  resultOf,
  type AuditEntry,
  type AuditFilter,
  type LoginAction,
} from '../model/audit-records';
import './audit-records.css';

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

type Draft = { from: string; to: string; actor: string; choice: string };
const emptyDraft: Draft = { from: '', to: '', actor: '', choice: '' };

type Props = {
  /** 第三個篩選欄的名稱與選項（登入類為動作，設定變更類為操作） */
  readonly choiceLabel: string;
  readonly choices: readonly { value: string; label: string }[];
  readonly headers: readonly string[];
  readonly rows: (entry: AuditEntry) => readonly React.ReactNode[];
  readonly load: (filter: AuditFilter, choice: string) => Promise<AuditPage>;
  readonly queryName: string;
};

function AuditRecords({
  choiceLabel,
  choices,
  headers,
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

const Result = ({ entry }: { entry: AuditEntry }) => {
  const result = resultOf(entry);
  return (
    <span className="operation-log__result" data-result={result}>
      {result}
    </span>
  );
};

const Browser = ({ entry }: { entry: AuditEntry }) =>
  entry.userAgent ? (
    <details className="audit-records__agent">
      <summary>{browserName(entry.userAgent)}</summary>
      <span>{entry.userAgent}</span>
    </details>
  ) : (
    '—'
  );

const dash = (value: string | null) => value ?? '—';

/** 登入類：登入成功與失敗、登出、逾時、撤銷與伺服器重啟。 */
export function LoginRecords() {
  return (
    <AuditRecords
      queryName="login"
      choiceLabel="動作"
      choices={loginActions.map((action) => ({ value: action, label: action }))}
      headers={['時間', '帳號', '動作', '來源 IP', '瀏覽器', '結果']}
      load={(filter, choice) =>
        loadLoginRecords(
          filter,
          (choice || undefined) as LoginAction | undefined,
        )
      }
      rows={(entry) => [
        timeText(entry.occurredAt),
        actorText(entry.actor),
        loginAction(entry),
        dash(entry.sourceIp),
        <Browser key="browser" entry={entry} />,
        <Result key="result" entry={entry} />,
      ]}
    />
  );
}

/** 設定變更類：登入以外的受稽核操作（控制命令屬操作類，不在此列）。 */
export function ConfigRecords() {
  return (
    <AuditRecords
      queryName="config"
      choiceLabel="操作"
      choices={configOperations.map((code) => ({
        value: code,
        label: operationName(code),
      }))}
      headers={['時間', '帳號', '操作', '對象', '來源 IP', '結果']}
      load={(filter, choice) =>
        loadConfigRecords({ ...filter, operation: choice })
      }
      rows={(entry) => [
        timeText(entry.occurredAt),
        actorText(entry.actor),
        operationName(entry.operation),
        dash(entry.targetName ?? entry.target),
        dash(entry.sourceIp),
        <Result key="result" entry={entry} />,
      ]}
    />
  );
}
