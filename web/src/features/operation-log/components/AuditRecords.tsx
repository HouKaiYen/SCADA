import {
  loadAllConfigRecords,
  loadAllLoginRecords,
  loadConfigRecords,
  loadLoginRecords,
} from '../api/audit-source';
import {
  actorText,
  browserName,
  configOperations,
  loginAction,
  loginActions,
  operationName,
  resultOf,
  type AuditEntry,
  type LoginAction,
} from '../model/audit-records';
import {
  configColumns,
  dash,
  loginColumns,
  targetText,
} from '../model/record-columns';
import { AuditRecordTable } from './AuditRecordTable';

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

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

/** 登入類：登入成功與失敗、登出、逾時、撤銷與伺服器重啟。 */
export function LoginRecords() {
  return (
    <AuditRecordTable
      queryName="login"
      choiceLabel="動作"
      choices={loginActions.map((action) => ({ value: action, label: action }))}
      columns={loginColumns}
      content="login-records"
      title="登入紀錄"
      loadAll={(filter, choice, context) =>
        loadAllLoginRecords(
          filter,
          (choice || undefined) as LoginAction | undefined,
          context,
        )
      }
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
    <AuditRecordTable
      queryName="config"
      choiceLabel="操作"
      choices={configOperations.map((code) => ({
        value: code,
        label: operationName(code),
      }))}
      columns={configColumns}
      content="config-records"
      title="設定變更紀錄"
      loadAll={(filter, choice, context) =>
        loadAllConfigRecords({ ...filter, operation: choice }, context)
      }
      load={(filter, choice) =>
        loadConfigRecords({ ...filter, operation: choice })
      }
      rows={(entry) => [
        timeText(entry.occurredAt),
        actorText(entry.actor),
        operationName(entry.operation),
        targetText(entry),
        dash(entry.sourceIp),
        <Result key="result" entry={entry} />,
      ]}
    />
  );
}
