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

/** 系統設定：先顯示主機狀態，再顯示設定、授權及最近操作。 */
export function SystemSettingsPage({
  licensing,
  recent,
}: {
  licensing: ReactNode;
  recent: ReactNode;
}) {
  return (
    <div className="system-settings">
      <HostSections />
      <div className="system-settings__license">{licensing}</div>
      <div className="system-settings__recent">{recent}</div>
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
    return (
      <div className="system-settings__server">
        {query.isError ? (
          <LoadError
            what="主機狀態"
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <LoadingBlock what="主機狀態" minHeight={144} />
        )}
      </div>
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
      <section
        className="panel system-settings__server"
        aria-labelledby="system-server"
      >
        <div>
          <h2 id="system-server">伺服器狀態</h2>
          <p
            className="system-settings__state"
            data-state={state}
            role="status"
          >
            {stateText}
          </p>
          {!restarting && (
            <p className="system-settings__uptime hint">
              已執行{' '}
              {formatUptime(
                (query.dataUpdatedAt - Date.parse(host.startedAt)) / 1000,
              )}
            </p>
          )}
          <p className="hint">軟體版本 {host.version}</p>
          <p className="hint">執行新版安裝檔即可就地更新，設定與資料會保留。</p>
        </div>
        <div className="system-settings__restart">
          <button
            type="button"
            disabled={!host.installed || restarting || restart.isPending}
            aria-describedby="system-restart-note"
            onClick={() => void restartServer()}
          >
            重新啟動 SCADA
          </button>
          <p id="system-restart-note" className="hint">
            {restarting
              ? '超過 1 分鐘沒有恢復時，請到主機查看右下角的 SCADA 圖示。'
              : host.installed
                ? '重新啟動期間監控、警報、控制與排程會暫停，完成後需重新登入。'
                : '目前未以 Windows 服務執行。重新啟動與開機自動啟動只有安裝版可以使用。'}
          </p>
          <ActionError error={restart.error} />
        </div>
      </section>
      <section
        className="panel system-settings__host"
        aria-labelledby="system-host"
      >
        <h2 id="system-host">主機設定</h2>
        <div className="system-settings__row">
          <div>
            <h3>開機自動啟動</h3>
            <p className="hint">
              {host.startsAtBoot
                ? '停電或 Windows 更新重新開機後，不需登入 Windows 就會恢復監控。'
                : '重新開機後不會監控，要有人到主機按兩下桌面的「SCADA」捷徑。'}
            </p>
          </div>
          <Switch
            label="電腦開機後自動啟動 SCADA"
            on={host.startsAtBoot}
            disabled={!host.installed || startup.isPending}
            onToggle={() => void toggleStartup()}
          />
        </div>
        <ActionError error={startup.error} />
        <div className="system-settings__network">
          <h3>連線資訊</h3>
          <p className="hint">連接埠 {host.port}（網頁與後端共用）</p>
          <dl>
            <div className="system-settings__network-row">
              <dt>內網</dt>
              <dd>
                {internal.length === 0
                  ? '未開放'
                  : internal.map((url) => <Address key={url} url={url} />)}
              </dd>
            </div>
            <div className="system-settings__network-row">
              <dt>對外</dt>
              <dd>
                {external ? (
                  <Address url={external} />
                ) : (
                  '未開放，只有內網的電腦可以連線。'
                )}
              </dd>
            </div>
          </dl>
        </div>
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
