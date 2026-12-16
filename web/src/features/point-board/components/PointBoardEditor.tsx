import { useState } from 'react';
import type { SitePage } from '@/features/site';
import { autoArrangeAll } from '../model/auto-arrange';
import { initialBoard, loadBoardContext } from '../model/board-context';
import { BoardPageEditor } from './BoardPageEditor';
import { SectionSettings, TileSettings } from './BoardSettings';
import {
  addSection,
  sameItem,
  type BoardItem,
  type PointBoard,
} from '../model/point-board';
import { savePointBoard } from '../api/point-board-store';
import './point-board.css';

/**
 * 工程區點位總表：與監控相同的版面上直接編輯。
 * 點選分區標題或格子後，在上方設定列調整，設定列不佔用版面寬度。
 */
export function PointBoardEditor({
  subsystemId,
  page,
  onDirtyChange,
}: {
  subsystemId: string;
  page: SitePage;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [context] = useState(loadBoardContext);
  const [board, setBoard] = useState(() =>
    initialBoard(context, subsystemId, page.id),
  );
  const [selected, setSelected] = useState<{
    sectionId: string;
    item?: BoardItem;
  }>();
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState('');

  function update(next: PointBoard) {
    setBoard(next);
    setDirty(true);
    onDirtyChange(true);
    setStatus('');
  }

  function save() {
    savePointBoard(subsystemId, page.id, board);
    setDirty(false);
    onDirtyChange(false);
    setStatus('已儲存，監控頁重新載入後更新。');
  }

  // 選取的分區與格子以目前內容為準（位置與顯示方式會變）
  const section = board.find(({ id }) => id === selected?.sectionId);
  const selectedItem =
    selected?.item &&
    section?.items.find(
      (item) => selected.item && sameItem(item, selected.item),
    );

  return (
    <div className="point-board">
      <div className="point-board__inspector">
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
            disabled={!dirty}
            onClick={save}
          >
            儲存圖控
          </button>
          <output aria-live="polite">
            {dirty ? '有未儲存的變更。' : status}
          </output>
        </div>
        {section && (
          <SectionSettings
            key={section.id}
            context={context}
            board={board}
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
