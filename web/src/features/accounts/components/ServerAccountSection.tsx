import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { sessionQuery } from '@/features/auth';
import { ConflictError, ValidationError } from '@/shared/api';
import { accountsQuery, roleOptionsQuery } from '../api/account-queries';
import { assignAccountRole, createAccount } from '../api/account-source';
import { ResetPasswordForm } from './ResetPasswordForm';

const createFailure = (error: unknown) =>
  error instanceof ConflictError
    ? '這個帳號已存在'
    : error instanceof ValidationError
      ? '帳號只能用英數字、-、_（64 字以內），密碼須 12 到 128 字元'
      : error instanceof Error
        ? error.message
        : '新增失敗';

const assignFailure = (error: unknown) =>
  error instanceof ConflictError
    ? '至少要保留一位工程人員，不能改掉最後一位'
    : error instanceof Error
      ? error.message
      : '變更失敗';

/** 本機帳號：資料來自伺服器，新增與改角色立即生效。 */
export function ServerAccountSection() {
  const client = useQueryClient();
  const accounts = useQuery(accountsQuery);
  const roles = useQuery(roleOptionsQuery);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('viewer');
  const [resetting, setResetting] = useState<string>();
  // 重設只用於其他帳號；自己的密碼走自行更換
  const self = client.getQueryData(sessionQuery.queryKey)?.username;

  const refresh = () => client.invalidateQueries({ queryKey: ['accounts'] });
  const create = useMutation({
    mutationFn: (input: Parameters<typeof createAccount>[0]) =>
      createAccount(input),
    onSuccess: () => {
      setName('');
      setPassword('');
      return refresh();
    },
  });
  const assign = useMutation({
    mutationFn: (input: { username: string; roleId: string }) =>
      assignAccountRole(input.username, input.roleId),
    onSettled: refresh,
  });

  const roleList = roles.data ?? [];
  const error = create.error ?? assign.error ?? accounts.error ?? roles.error;
  const message = create.isError
    ? createFailure(create.error)
    : assign.isError
      ? assignFailure(assign.error)
      : error instanceof Error
        ? error.message
        : '';

  return (
    <section className="panel accounts__users" aria-label="帳號">
      <h2>帳號</h2>
      <table className="accounts__table accounts__accounts">
        <thead>
          <tr>
            <th scope="col">帳號</th>
            <th scope="col">角色</th>
            <th scope="col">密碼</th>
          </tr>
        </thead>
        <tbody>
          {(accounts.data ?? []).map((account) => (
            <Fragment key={account.username}>
              <tr>
                <th scope="row">
                  {account.username}
                  {account.mustChange && (
                    <span className="accounts__tag">下次登入提醒換密碼</span>
                  )}
                </th>
                <td>
                  <select
                    aria-label={`${account.username} 的角色`}
                    value={account.roleId}
                    disabled={assign.isPending}
                    onChange={(event) => {
                      create.reset();
                      assign.mutate({
                        username: account.username,
                        roleId: event.target.value,
                      });
                    }}
                  >
                    {roleList.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  {account.username !== self && (
                    <button
                      type="button"
                      aria-label={`重設 ${account.username} 的密碼`}
                      onClick={() => setResetting(account.username)}
                    >
                      重設密碼
                    </button>
                  )}
                </td>
              </tr>
              {resetting === account.username && (
                <tr>
                  <td colSpan={3}>
                    <ResetPasswordForm
                      username={account.username}
                      onDone={() => {
                        setResetting(undefined);
                        void refresh();
                      }}
                      onCancel={() => setResetting(undefined)}
                    />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      <form
        className="accounts__inline"
        onSubmit={(event) => {
          event.preventDefault();
          assign.reset();
          create.mutate({ username: name.trim(), password, roleId });
        }}
      >
        <input
          aria-label="新帳號名稱"
          placeholder="新帳號名稱"
          autoComplete="off"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          type="password"
          aria-label="新帳號密碼"
          placeholder="密碼（12 字元以上）"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <select
          aria-label="新帳號的角色"
          value={roleId}
          onChange={(event) => setRoleId(event.target.value)}
        >
          {roleList.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </select>
        <button className="primary" disabled={create.isPending}>
          新增帳號
        </button>
      </form>
      {/* 放在最下方，出現時不推動帳號表 */}
      {message && (
        <p className="accounts__alert" role="alert">
          {message}
        </p>
      )}
    </section>
  );
}
