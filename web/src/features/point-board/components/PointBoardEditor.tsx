import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { allMessages, ConflictError } from '@/shared/api';
import { LoadError, LoadingBlock } from '@/shared/ui';
import type { SitePage } from '@/features/site';
import {
  pointBoardKey,
  pointBoardQuery,
  savePointBoard,
  type StoredBoard,
} from '../api/point-board-api';
import { autoArrangeAll } from '../model/auto-arrange';
import { useAlarmGroups } from '@/features/alarms';
import { boardContent, loadBoardContext } from '../model/board-context';
import { BoardPageEditor } from './BoardPageEditor';
import { SectionSettings } from './SectionSettings';
import { TileSettings } from './TileSettings';
import {
  addSection,
  sameItem,
  type BoardItem,
  type PointBoard,
} from '../model/point-board';
import './point-board.css';

type Props = {
  subsystemId: string;
  page: SitePage;
  onDirtyChange: (dirty: boolean) => void;
};

/** 讀到伺服器的內容後開始編輯；重新讀取時以新內容重新開始。 */
export function PointBoardEditor(props: Props) {
  const query = useQuery(pointBoardQuery(props.subsystemId, props.page.id));
  // 草稿在建立時取用警報群組，讀到後才開始編輯
  const groups = useAlarmGroups();
  const [reloads, setReloads] = useState(0);
  if (query.isError)
    return (
      <LoadError
        what="點位總表"
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  if (groups.isError && !groups.data)
    return (
      <LoadError
        what="警報群組"
        error={groups.error}
        onRetry={() => void groups.refetch()}
      />
    );
  if (!query.data || !groups.data)
    return <LoadingBlock what="點位總表" minHeight={200} />;
  return (
    <BoardDraft
      key={reloads}
      {...props}
      stored={query.data}
      onReload={async () => {
        const { isSuccess } = await query.refetch();
        if (!isSuccess) return;
        props.onDirtyChange(false);
        setReloads((count) => count + 1);
      }}
    />
  );
}

const itemsOf = (board: PointBoard) => board.flatMap(({ items }) => items);

/**
 * 工程區點位總表：與監控相同的版面上直接編輯。
 * 點選分區標題或格子後，在上方設定列調整，設定列不佔用版面寬度。
 */
function BoardDraft({
  subsystemId,
  page,
  onDirtyChange,
  stored,
  onReload,
}: Props & { stored: StoredBoard; onReload: () => Promise<void> }) {
  const client = useQueryClient();
  const [context] = useState(loadBoardContext);
  const [board, setBoard] = useState(() =>
    boardContent(context, subsystemId, stored),
  );
  // 可加入的設備與點位：已存入這張總表的，移除後儲存前仍可加回
  const [placed, setPlaced] = useState(() => itemsOf(board));
  const latest = useRef(board);
  const [version, setVersion] = useState(stored.version);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<{
    message: string;
    conflict: boolean;
  }>();
  const [selected, setSelected] = useState<{
    sectionId: string;
    item?: BoardItem;
  }>();
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState('');

  function update(next: PointBoard) {
    latest.current = next;
    setBoard(next);
    setDirty(true);
    onDirtyChange(true);
    setStatus('');
  }

  async function save() {
    setSaving(true);
    setFailure(undefined);
    try {
      const saved = await savePointBoard(subsystemId, page.id, {
        version,
        sections: board,
      });
      client.setQueryData(pointBoardKey(subsystemId, page.id), saved);
      setVersion(saved.version);
      setPlaced(itemsOf(board));
      // 儲存期間又改過時仍有未儲存的變更
      const unchanged = latest.current === board;
      setDirty(!unchanged);
      onDirtyChange(!unchanged);
      setStatus('已儲存。');
    } catch (error) {
      const conflict =
        error instanceof ConflictError && error.code !== 'lockedByOther';
      setFailure({
        conflict,
        message: conflict
          ? '這張總表已被其他人更新，你的變更尚未儲存。重新讀取會放棄畫面上的變更。'
          : allMessages(error)
              .map(({ message }) => message)
              .join('；'),
      });
    } finally {
      setSaving(false);
    }
  }

  // 選取的分區與格子以目前內容為準（位置與顯示方式會變）
  const section = board.find(({ id }) => id === selected?.sectionId);
  const selectedItem =
    selected?.item &&
    section?.items.find(
      (item) => selected.item && sameItem(item, selected.item),
    );

  return (
    <div className="point-board point-board--editor">
      <div className="panel point-board__inspector">
        <div className="point-board__toolbar">
          <span className="hint">
            {section
              ? '拖曳分區標題列移動、拉右下角調整大小；分區內拖曳格子擺放。'
              : '點選分區標題列或格子後在這裡設定；畫面與監控相同。'}
          </span>
          <button
            type="button"
            onClick={() => {
              const id = crypto.randomUUID();
              update(addSection(board, '新分區', id));
              setSelected({ sectionId: id });
            }}
          >
            ＋ 新增分區
          </button>
          <button
            type="button"
            disabled={!board.length}
            title="每個分區都依文字寬度調整格子大小並重新排列"
            onClick={() => update(autoArrangeAll(board))}
          >
            整頁自動排版
          </button>
          <button
            type="button"
            className="primary"
            disabled={!dirty || saving}
            onClick={() => void save()}
          >
            儲存圖控
          </button>
          <output aria-live="polite">
            {dirty ? '有未儲存的變更。' : status}
          </output>
        </div>
        {failure && (
          <div className="data-feedback data-feedback--error" role="alert">
            <span>{failure.message}</span>
            {failure.conflict && (
              <button type="button" onClick={() => void onReload()}>
                重新讀取
              </button>
            )}
          </div>
        )}
        {section && (
          <SectionSettings
            key={section.id}
            context={context}
            board={board}
            placed={placed}
            page={{ subsystemId, pageId: page.id }}
            section={section}
            onChange={update}
            onRemoved={() => setSelected(undefined)}
          />
        )}
        {section && selectedItem && (
          <TileSettings
            context={context}
            board={board}
            section={section}
            item={selectedItem}
            onChange={update}
            onDone={() => setSelected({ sectionId: section.id })}
          />
        )}
      </div>
      {board.length === 0 ? (
        <p className="panel">尚未建立分區，請按「＋ 新增分區」開始。</p>
      ) : (
        <BoardPageEditor
          context={context}
          board={board}
          selectedSectionId={selected?.sectionId}
          selectedItem={selectedItem}
          onSelectSection={(sectionId) =>
            setSelected(sectionId ? { sectionId } : undefined)
          }
          onSelectTile={(sectionId, item) => setSelected({ sectionId, item })}
          onChange={update}
        />
      )}
    </div>
  );
}
