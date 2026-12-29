import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { sessionQuery } from '@/features/auth';
import { LoadError, LoadingBlock, Toast } from '@/shared/ui';
import { communicationStatusQuery } from '../api/communication-status-queries';
import {
  setConnectionEnabled,
  setBacnetDeviceEnabled,
  setModuleEnabled,
} from '../api/communication-status-source';
import {
  buildRows,
  canToggleCommunication,
  stateLabels,
  summarize,
  type CommRow,
  type CommState,
} from '../model/comm-status';
import './communication-status.css';

const icons: Record<CommState, string> = {
  normal: '●',
  abnormal: '✕',
  disabled: '⏸',
  unknown: '○',
};

function formatTime(value: string | null) {
  if (value === null) return '尚無紀錄';
  return new Date(value).toLocaleString('zh-TW', { hour12: false });
}

type RowProps = {
  row: CommRow;
  canToggle: boolean;
  onToggle: (row: CommRow, enabled: boolean) => void;
};

function StatusRow({ row, canToggle, onToggle }: RowProps) {
  return (
    <li className="comm-row" data-state={row.state} data-kind={row.kind}>
      <span className="comm-row__state">
        <span aria-hidden="true">{icons[row.state]} </span>
        {stateLabels[row.state]}
      </span>
      <span className="comm-row__name">
        <strong>{row.name}</strong>
        <small>{row.detail}</small>
      </span>
      <span className="comm-row__reason">{row.reason ?? ''}</span>
      <span className="comm-row__time">
        {row.since !== null && <span>異常開始：{formatTime(row.since)}</span>}
        <span>最近成功：{formatTime(row.lastSuccessAt)}</span>
      </span>
      {canToggle && (
        <span className="comm-row__action">
          {row.state === 'disabled' ? (
            <button
              type="button"
              disabled={row.lockedByParent}
              title={row.lockedByParent ? '所屬連線已停用' : undefined}
              aria-label={`恢復 ${row.name}`}
              onClick={() => onToggle(row, true)}
            >
              恢復
            </button>
          ) : (
            <button
              type="button"
              className="danger"
              aria-label={`停用 ${row.name}`}
              onClick={() => onToggle(row, false)}
            >
              停用
            </button>
          )}
        </span>
      )}
    </li>
  );
}

/** 通訊狀態：全部連線與其模組的通訊是否正常；有權限者可停用或恢復。 */
export function CommunicationStatusPage() {
  const status = useQuery(communicationStatusQuery);
  const { data: session } = useQuery(sessionQuery);
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: ({ row, enabled }: { row: CommRow; enabled: boolean }) =>
      row.kind === 'module'
        ? setModuleEnabled(row.id, enabled)
        : row.kind === 'bacnet'
          ? setBacnetDeviceEnabled(row.id, enabled)
          : setConnectionEnabled(row.id, enabled),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: communicationStatusQuery.queryKey,
      }),
  });

  if (status.isError && !status.data)
    return (
      <LoadError
        what="通訊狀態"
        error={status.error}
        onRetry={() => void status.refetch()}
      />
    );
  if (!status.data) return <LoadingBlock what="通訊狀態" minHeight={200} />;

  const rows = buildRows(status.data.connections, status.data.bacnetDevices);
  const summary = summarize(rows);
  const canToggle = canToggleCommunication(session);
  const onToggle = (row: CommRow, enabled: boolean) =>
    toggle.mutate({ row, enabled });

  return (
    <section className="panel comm-status" data-wide>
      <h2>通訊狀態</h2>
      <p className="comm-status__summary" aria-label="通訊狀態摘要">
        <span data-state="normal">正常 {summary.normal}</span>
        <span data-state="abnormal">異常 {summary.abnormal}</span>
        <span data-state="disabled">停用 {summary.disabled}</span>
        {summary.unknown > 0 && (
          <span data-state="unknown">狀態未知 {summary.unknown}</span>
        )}
      </p>
      {toggle.isError && (
        <Toast
          key={toggle.submittedAt}
          tone="error"
          sticky
          title="停用或恢復失敗，請稍後再試。"
          onClose={() => toggle.reset()}
        />
      )}
      {rows.length === 0 ? (
        <p>
          尚未建立任何通訊設備。工程人員請至{' '}
          <Link to="/engineering?step=communication">工程工作區</Link> →
          通訊連線新增。
        </p>
      ) : (
        <ul className="comm-list">
          {rows.map((row) => (
            <li key={row.id} className="comm-group">
              <ul>
                <StatusRow
                  row={row}
                  canToggle={canToggle}
                  onToggle={onToggle}
                />
                {row.modules.map((child) => (
                  <StatusRow
                    key={child.id}
                    row={child}
                    canToggle={canToggle}
                    onToggle={onToggle}
                  />
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
