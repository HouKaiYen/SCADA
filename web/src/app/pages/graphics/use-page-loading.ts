import {
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { sessionQuery } from '@/features/auth';
import {
  pageSnapshotQuery,
  usePageSnapshots,
  useServerEquipment,
} from '@/features/equipment';
import { graphicSettingsQuery, pageLayoutQuery } from '@/features/graphics';
import { needsWholeSubsystem, pointBoardQuery } from '@/features/point-board';
import { isBoardPage, type SitePage } from '@/features/site';

/** 已讀到內容，且沒有正在重讀。 */
const isLoaded = ({
  isSuccess,
  fetchStatus,
}: Pick<UseQueryResult, 'isSuccess' | 'fetchStatus'>) =>
  isSuccess && fetchStatus === 'idle';

/** 重讀一頁的快照；第一次讀取還沒回來時沿用，不重複請求。 */
const reread = (
  client: QueryClient,
  subsystemId: string,
  pages: readonly SitePage[],
) => {
  for (const { id } of pages)
    void client.refetchQueries({
      queryKey: pageSnapshotQuery(subsystemId, id).queryKey,
    });
};

/**
 * 圖控目前頁的資料：版面、標記設定與監控快照，讀到就顯示，不等其他頁。
 * 顯示後才在背景預抓清單上的前後兩頁；預抓的快照到換過去時才套用，不影響目前頁的讀值。
 * 編輯時設備用完整的工程資料，快照只提供讀值，不必等它。
 */
export function usePageLoading({
  subsystemId,
  pages,
  floor,
  editing,
}: {
  subsystemId: string;
  /** 清單由下到上 */
  pages: readonly SitePage[];
  floor: SitePage;
  editing: boolean;
}) {
  const client = useQueryClient();
  const { data: session } = useQuery(sessionQuery);
  // 監控畫面的設備與讀值來自伺服器；工程人員有完整的設備清單，只取讀值，讓編輯畫面與監控相同
  const applyEquipment = useServerEquipment(session);
  const isBoard = isBoardPage(floor);
  // 編輯時由總表編輯器自己讀取，這裡只看內容，不多送請求
  const board = useQuery({
    ...pointBoardQuery(subsystemId, floor.id),
    enabled: isBoard && !editing,
  });
  const whole =
    isBoard && !!board.data && needsWholeSubsystem(subsystemId, board.data);

  const [shownPage, setShownPage] = useState<string>();
  const prefetching = shownPage === floor.id;
  const index = pages.indexOf(floor);
  const near = pages.filter((_, at) => Math.abs(at - index) <= 1);
  const loaded = whole ? pages : near;
  const isNeeded = (page: SitePage) => whole || page === floor;

  const snapshots = useQueries({
    queries: loaded.map((page) => ({
      ...pageSnapshotQuery(subsystemId, page.id),
      enabled: session !== undefined && (isNeeded(page) || prefetching),
    })),
  });
  const layouts = useQueries({
    queries: near.map((page) => ({
      ...pageLayoutQuery(subsystemId, page.id),
      enabled: !isBoardPage(page) && (page === floor || prefetching),
    })),
  });
  const layout = layouts[near.indexOf(floor)];
  const settings = useQuery(graphicSettingsQuery(subsystemId));

  const needed = loaded.flatMap((page, at) =>
    isNeeded(page) ? [{ page, snapshot: snapshots[at] }] : [],
  );
  const screens = needed.flatMap(({ page, snapshot }) =>
    snapshot.data ? [{ pageId: page.id, screen: snapshot.data }] : [],
  );
  const screensShown = usePageSnapshots(
    screens.length === needed.length
      ? { subsystemId, pages: screens, applyEquipment }
      : undefined,
  );

  // 重讀中的舊版面也不可編輯，否則儲存會蓋過或衝突
  const layoutReady = (isBoard || isLoaded(layout)) && isLoaded(settings);
  const failed =
    [...(isBoard ? [] : [layout]), settings].find(({ isError }) => isError) ??
    (editing
      ? undefined
      : needed.find(({ snapshot }) => snapshot.isError)?.snapshot);
  const ready = !failed && layoutReady && (editing || screensShown);
  if (ready && !prefetching) setShownPage(floor.id);

  // 換到這一頁：預抓失敗或被中止過的重新請求，已在路上的沿用；離開時中止還沒回來的請求
  useEffect(() => {
    const keys = [
      pageSnapshotQuery(subsystemId, floor.id).queryKey,
      pageLayoutQuery(subsystemId, floor.id).queryKey,
    ];
    for (const queryKey of keys)
      void client.refetchQueries({
        queryKey,
        predicate: ({ state }) => state.data === undefined,
      });
    return () => {
      for (const queryKey of keys) void client.cancelQueries({ queryKey });
    };
  }, [client, subsystemId, floor.id]);

  // 需要整個子系統時，先前預抓的鄰頁可能已是舊的
  useEffect(() => {
    if (whole)
      reread(
        client,
        subsystemId,
        pages.filter((page) => page !== floor),
      );
  }, [client, subsystemId, pages, floor, whole]);

  return {
    ready,
    /** 讀取失敗的原因與重新讀取 */
    failed: failed && {
      error: failed.error,
      retry: () => void failed.refetch(),
    },
    /** 已讀到的版面版本；改變時以新內容重新開始編輯，讀到前為 undefined */
    layoutVersion:
      layoutReady && !failed
        ? `${isBoard ? '' : layout.dataUpdatedAt}|${settings.dataUpdatedAt}`
        : undefined,
    /**
     * 重讀目前頁的快照（換頁、內容變更或斷線恢復）。預抓的頁不重讀：換過去時一定會重讀。
     */
    rereadScreens: () =>
      reread(
        client,
        subsystemId,
        needed.map(({ page }) => page),
      ),
    /** 重新讀取目前頁的版面與標記設定 */
    reloadLayout: () =>
      Promise.all([settings.refetch(), ...(isBoard ? [] : [layout.refetch()])]),
  };
}
