import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { useRef, useState } from 'react';
import { sessionQuery } from '@/features/auth';
import { camerasQuery } from '@/features/cameras';
import { useGraphicLocks } from '@/features/graphics';
import { pointBoardKey } from '@/features/point-board';
import {
  currentSiteConfig,
  isBoardPage,
  type SitePage,
  usePlanSrc,
} from '@/features/site';
import type { Subsystem } from '@/features/subsystems';
import { confirmDiscard, LoadError, LoadingBlock } from '@/shared/ui';
import { GraphicContent } from './GraphicContent';
import { GraphicEmpty } from './GraphicEmpty';
import { GraphicWorkbench } from './GraphicWorkbench';
import { useGraphicLayout } from './use-graphic-layout';
import { usePageLoading } from './use-page-loading';
import { usePageSubscription } from './use-page-subscription';

type PageProps = { subsystem: Subsystem; editing: boolean };

/** 子系統圖控：頁面導覽只列出該子系統配置的頁面。 */
export function GraphicPage(props: PageProps) {
  const { subsystem, editing } = props;
  const [pages] = useState(() => {
    const config = currentSiteConfig();
    const ids = config.subsystemPages[subsystem.id];
    return config.pages.filter(({ id }) => ids.includes(id));
  });
  if (!pages.length)
    return (
      <GraphicEmpty
        text={`${subsystem.name}尚未配置頁面。`}
        editing={editing}
      />
    );
  return <GraphicPages {...props} pages={pages} />;
}

/** 工作區的版面樣式；讀取中就先套用，內容出現時不改變版面。 */
function workbenchClass({ subsystem, editing }: PageProps, floor: SitePage) {
  if (isBoardPage(floor)) return 'graphic-workbench--board';
  if (subsystem.id === 'lighting')
    return editing ? '' : 'lighting-graphic-page';
  return 'graphic-workbench--plan';
}

function GraphicPages({
  subsystem,
  editing,
  pages,
}: PageProps & { pages: readonly SitePage[] }) {
  // 網址可指定開啟的頁面（例如警報跳轉），找不到時為第一頁
  const [search] = useSearchParams();
  const requestedPage = search.get('page');
  const [floor, setFloor] = useState(
    () => pages.find(({ id }) => id === requestedPage) ?? pages[0],
  );
  const client = useQueryClient();
  const { data: session } = useQuery(sessionQuery);
  const holders = useGraphicLocks(subsystem.id, editing);
  const loading = usePageLoading({
    subsystemId: subsystem.id,
    pages,
    floor,
    editing,
  });
  // 重新讀取後以新內容重新開啟目前頁面的編輯
  const [epoch, setEpoch] = useState(0);
  const floorId = useRef(floor.id);
  usePageSubscription({
    subsystemId: subsystem.id,
    pageId: floor.id,
    editing,
    onSnapshotRequired: loading.rereadScreens,
  });
  const src = usePlanSrc(floor.plan);
  const draft = useGraphicLayout(subsystem.id, floor, loading.layoutVersion);
  const { layout, dirty, leave } = draft;

  async function selectFloor(selected: SitePage) {
    if (selected.id === floor.id) return;
    if (dirty && !(await confirmDiscard())) return;
    floorId.current = selected.id;
    setFloor(selected);
    leave();
  }

  async function refresh() {
    const current = floor;
    client.removeQueries({
      queryKey: pointBoardKey(subsystem.id, current.id),
    });
    client.removeQueries({ queryKey: camerasQuery(current.id).queryKey });
    await loading.reloadLayout();
    if (floorId.current === current.id) setEpoch((count) => count + 1);
  }

  return (
    <GraphicWorkbench
      className={workbenchClass({ subsystem, editing }, floor)}
      subsystemId={subsystem.id}
      editing={editing}
      pages={pages}
      floor={floor}
      src={src}
      holders={holders}
      session={session}
      dirty={dirty}
      epoch={epoch}
      onSelectFloor={(selected) => void selectFloor(selected)}
      onRefresh={() => void refresh()}
    >
      {loading.failed ? (
        <LoadError
          what="圖控版面"
          error={loading.failed.error}
          onRetry={loading.failed.retry}
        />
      ) : loading.ready && layout ? (
        <GraphicContent
          subsystem={subsystem}
          editing={editing}
          floor={floor}
          src={src}
          layout={layout}
          draft={draft}
          onReload={() => void refresh()}
        />
      ) : (
        <LoadingBlock what="圖控版面" minHeight={200} />
      )}
    </GraphicWorkbench>
  );
}
