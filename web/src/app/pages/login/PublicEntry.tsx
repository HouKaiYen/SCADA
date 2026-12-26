import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  activeCount,
  alarmCountsQuery,
  AlarmMonitor,
  useAutoJump,
} from '@/features/alarms';
import { sessionQuery } from '@/features/auth';
import { RealtimeProvider, type RealtimeConnection } from '@/shared/realtime';
import { AlarmLevelBadge } from '@/shared/ui';
import './public-entry.css';

/** 使用者正在輸入帳號密碼時不自動切換畫面，只顯示通知。 */
const isTyping = () =>
  ['username', 'password'].some(
    (id) => !!document.querySelector<HTMLInputElement>(`#${id}`)?.value,
  );

/**
 * 登入頁的免登入查看入口：一個按鈕進入監控總覽；有警報時閃爍並在右下角通知，可自動跳到圖控。
 * 是否符合條件由伺服器判斷，外部連線或沒有開放的子系統時不會出現這一區。
 */
export function PublicEntry({
  connection,
}: {
  connection: RealtimeConnection;
}) {
  const { data: session } = useQuery({
    ...sessionQuery,
    refetchOnMount: 'always',
    refetchInterval: 30_000,
  });
  if (!session?.visitor) return null;
  return (
    <RealtimeProvider connection={connection}>
      <VisitorEntry connection={connection} />
    </RealtimeProvider>
  );
}

function VisitorEntry({ connection }: { connection: RealtimeConnection }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [autoJump, setAutoJump] = useState(true);
  const { data: counts } = useQuery(alarmCountsQuery());
  const alarms = counts ? activeCount(counts) : 0;

  useEffect(() => {
    void connection.start();
    // 開放範圍改變時伺服器中斷訪客連線；接回後重新判斷
    const stopWaiting = connection.onReconnected(
      () => void client.invalidateQueries(),
    );
    return () => {
      stopWaiting();
      void connection.stop();
    };
  }, [client, connection]);
  useAutoJump(autoJump, isTyping);

  return (
    <section className="public-entry" aria-label="免登入查看">
      <button
        type="button"
        className="public-entry__enter"
        onClick={() => navigate('/monitoring')}
      >
        免登入查看
        {alarms > 0 && <AlarmLevelBadge level="重大" text={`警報 ${alarms}`} />}
      </button>
      <label>
        <input
          type="checkbox"
          checked={autoJump}
          onChange={(event) => setAutoJump(event.target.checked)}
        />
        有警報時自動跳到圖控
      </label>
      <AlarmMonitor />
    </section>
  );
}
