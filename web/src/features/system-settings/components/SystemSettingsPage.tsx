import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { allMessages, SessionExpiredError } from '@/shared/api';
import { confirmAction, LoadError, LoadingBlock, Switch } from '@/shared/ui';
import {
  hostStatusQuery,
  useRestartServer,
  useStartupSetting,
} from '../api/host-queries';
import { externalUrl, formatUptime, internalUrls } from '../model/host';
import './system-settings.css';

/** 系統設定：左欄是主機狀態與設定；授權與最近操作由呼叫端傳入，主機狀態讀不到時照常顯示。 */
export function SystemSettingsPage({
  licensing,
  recent,
}: {
  licensing: ReactNode;
  recent: ReactNode;
}) {
  return (
    <div className="system-settings">
      <div className="system-settings__column">
        <HostSections />
      </div>
      <div className="system-settings__column">
        {licensing}
        {recent}
      </div>
    </div>
  );
}

/** 主機的狀態、開機啟動與連線資訊。 */
function HostSections() {
  const queryClient = useQueryClient();
  const restart = useRestartServer();
  const startup = useStartupSetting();
  // 要求重新啟動時的啟動時間；讀到不同的啟動時間才算恢復
  const [restartedFrom, setRestartedFrom] = useState<string>();
  const query = useQuery({
    ...hostStatusQuery,
    refetchInterval: ({ state }) =>
      restartedFrom !== undefined && state.data?.startedAt === restartedFrom
        ? 2_000
        : 10_000,
  });
  const startedAt = query.data?.startedAt;

  useEffect(() => {
    if (restartedFrom !== undefined && startedAt !== restartedFrom)
      void queryClient.invalidateQueries();
  }, [queryClient, restartedFrom, startedAt]);

  // 重新啟動期間讀不到伺服器時保留畫面
  if (query.data === undefined)
    return query.isError ? (
      <LoadError
        what="主機狀態"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    ) : (
      <LoadingBlock what="主機狀態" minHeight={240} />
    );
  const host = query.data;
  const restarting =
    restartedFrom !== undefined && host.startedAt === restartedFrom;

  async function restartServer() {
    const accepted = await confirmAction({
      action: '重新啟動',
      message:
        '約需 10 秒，期間監控、警報、控制與排程會暫停。完成後監控自動恢復，需重新登入。',
    });
    if (accepted)
      restart.mutate(undefined, {
        onSuccess: () => setRestartedFrom(host.startedAt),
      });
  }

  async function toggleStartup() {
    if (
      host.startsAtBoot &&
      !(await confirmAction({
        action: '關閉自動啟動',
        message:
          '停電或 Windows 更新重新開機後，SCADA 不會執行：沒有監控、警報與排程，網頁也打不開，要有人到主機按兩下桌面的「SCADA」捷徑。',
        danger: true,
      }))
    )
      return;
    startup.mutate(!host.startsAtBoot);
  }

  const [state, stateText] = restarting
    ? ['離線', '啟動中…']
    : host.running
      ? ['正常', '正常運行']
      : ['異常', '監控已停止'];
  const external = externalUrl(host.externalAddress);
  const internal = internalUrls(host);

  return (
    <>
      <section className="panel" aria-labelledby="system-server">
        <h2 id="system-server">伺服器狀態</h2>
        <div className="system-settings__row">
          <span role="status">
            <span className="status" data-state={state}>
              {stateText}
            </span>
          </span>
          <span className="system-settings__grow">
            {!restarting &&
              `已執行 ${formatUptime(
                (query.dataUpdatedAt - Date.parse(host.startedAt)) / 1000,
              )}`}
          </span>
          <button
            type="button"
            disabled={!host.installed || restarting || restart.isPending}
            onClick={() => void restartServer()}
          >
            重新啟動 SCADA
          </button>
        </div>
        <ActionError error={restart.error} />
        <p className="hint">
          {restarting
            ? '超過 1 分鐘沒有恢復時，請到主機查看右下角的 SCADA 圖示。'
            : host.installed
              ? '重新啟動期間監控、警報、控制與排程會暫停，完成後需重新登入。'
              : '目前不是以安裝版（Windows 服務）執行：重新啟動與開機自動啟動只有安裝版可以使用。'}
        </p>
      </section>
      <section className="panel" aria-labelledby="system-startup">
        <h2 id="system-startup">開機啟動</h2>
        <div className="system-settings__row">
          <span className="system-settings__grow">
            電腦開機後自動啟動 SCADA
          </span>
          <Switch
            label="電腦開機後自動啟動 SCADA"
            on={host.startsAtBoot}
            disabled={!host.installed || startup.isPending}
            onToggle={() => void toggleStartup()}
          />
        </div>
        <ActionError error={startup.error} />
        <p className="hint">
          {host.startsAtBoot
            ? '停電或 Windows 更新重新開機後，不需登入 Windows 就會恢復監控。'
            : '重新開機後不會監控，要有人到主機按兩下桌面的「SCADA」捷徑。'}
        </p>
      </section>
      <section className="panel" aria-labelledby="system-addresses">
        <h2 id="system-addresses">連線資訊</h2>
        <p className="hint">連接埠 {host.port}（網頁與後端共用）</p>
        <h3>內網</h3>
        {internal.length === 0 ? (
          <p>未開放</p>
        ) : (
          internal.map((url) => <Address key={url} url={url} />)
        )}
        <h3>對外</h3>
        {external ? (
          <Address url={external} />
        ) : (
          <p>未開放，只有內網的電腦可以連線。</p>
        )}
      </section>
    </>
  );
}

/** 主機操作失敗的原因；登入到期由重新登入流程處理。 */
function ActionError({ error }: { error: Error | null }) {
  if (!error || error instanceof SessionExpiredError) return null;
  return (
    <p className="system-settings__error" role="alert">
      {allMessages(error)
        .map((item) => item.message)
        .join('')}
    </p>
  );
}

function Address({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="system-settings__row">
      <code>{url}</code>
      <button
        type="button"
        aria-label={`複製 ${url}`}
        onClick={() =>
          void navigator.clipboard?.writeText(url).then(() => setCopied(true))
        }
      >
        {copied ? '已複製' : '複製'}
      </button>
    </div>
  );
}
