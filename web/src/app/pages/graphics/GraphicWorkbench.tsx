import { Fragment, useRef, type ReactNode } from 'react';
import {
  useVirtualButtonsReady,
  VirtualButtonBar,
} from '@/features/automation';
import {
  GraphicFloorRail,
  GraphicLockScope,
  useGraphicLocks,
} from '@/features/graphics';
import { isBoardPage, type SitePage } from '@/features/site';
import { LoadingBlock } from '@/shared/ui';
import { usePageSlide } from './use-page-slide';

/** 圖控工作區：頁面導覽、監控的虛擬按鍵列與編輯鎖。 */
export function GraphicWorkbench({
  className,
  subsystemId,
  editing,
  pages,
  floor,
  src,
  holders,
  session,
  dirty,
  epoch,
  onSelectFloor,
  onRefresh,
  children,
}: {
  className: string;
  subsystemId: string;
  editing: boolean;
  pages: readonly SitePage[];
  floor: SitePage;
  /** 平面圖檔位址 */
  src: string | null | undefined;
  holders: ReturnType<typeof useGraphicLocks>;
  session?: { username: string; manageRoles?: boolean } | null;
  dirty: boolean;
  /** 重新讀取的次數；改變時編輯內容重新開啟 */
  epoch: number;
  onSelectFloor: (selected: SitePage) => void;
  onRefresh: () => void;
  children: ReactNode;
}) {
  // 按鍵列的高度確定後才畫圖面，避免圖面先大後小
  const ready = useVirtualButtonsReady() || editing;
  // 編輯版面要先登記這一頁；沒有圖面可擺放時沒有東西可改
  const lockable =
    editing && (isBoardPage(floor) || Boolean(floor.plan && src));
  const area = useRef<HTMLDivElement>(null);
  const { content, bounce } = usePageSlide(pages, floor.id);
  return (
    <div className={`graphic-workbench ${className}`} ref={area}>
      <GraphicFloorRail
        pages={pages}
        selectedId={floor.id}
        onSelect={onSelectFloor}
        holders={editing ? holders : undefined}
        // 編輯時只有清單可滾動換頁，避免擺放途中離開
        wheelArea={editing ? undefined : area}
        onEdge={bounce}
      />
      <div className="graphic-workbench__main" ref={content}>
        {!editing && (
          <VirtualButtonBar
            // 與圖面元件同層，key 不可和它們的 floor.id 重複，否則切換樓層時舊的按鍵列會殘留
            key={`buttons-${floor.id}`}
            subsystemId={subsystemId}
            pageId={floor.id}
          />
        )}
        {lockable ? (
          <GraphicLockScope
            key={floor.id}
            subsystemId={subsystemId}
            pageId={floor.id}
            ownName={session?.username}
            canTakeOver={session?.manageRoles === true}
            dirty={dirty}
            onRefresh={onRefresh}
          >
            <Fragment key={epoch}>{children}</Fragment>
          </GraphicLockScope>
        ) : ready ? (
          children
        ) : (
          <LoadingBlock what="圖控版面" minHeight={200} />
        )}
      </div>
    </div>
  );
}
