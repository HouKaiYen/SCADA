import { useState } from 'react';
import { DeviceCard } from '../../shared/floor-plan/DeviceCard';
import type { SiteFloor } from '../site/site-floors';
import { AlarmRows } from './AlarmRows';
import {
  initialBoard,
  loadBoardContext,
  resolveItem,
  type BoardEntry,
} from './board-context';
import { sectionStyle } from './board-layout';
import { SectionTiles } from './SectionTiles';
import { useBoardView } from './use-board-view';
import '../../shared/floor-plan/floor-plan.css';
import './point-board.css';

const alarmHeadings = {
  group: '群組內的警報',
  equipment: '此設備的警報',
  point: '此點位的警報',
} as const;

/** 監控區點位總表：依格線排列；點選格子在旁邊看明細、確認警報，卡片模式直接操作。 */
export function PointBoardMonitor({
  subsystemId,
  page,
}: {
  subsystemId: string;
  page: SiteFloor;
}) {
  const [context] = useState(loadBoardContext);
  const [board] = useState(() => initialBoard(context, subsystemId, page.id));
  const boardView = useBoardView(context);
  const [selectedKey, setSelectedKey] = useState<string>();
  const sections = board.map((section) => ({
    ...section,
    entries: section.items.flatMap((item) => resolveItem(context, item) ?? []),
  }));
  const entries = sections.flatMap((section) => section.entries);
  const selected = entries.find(({ key }) => key === selectedKey);

  function deviceCard(entry: BoardEntry) {
    const { device } = boardView.view(entry);
    return device ? (
      <DeviceCard
        device={device}
        onAcknowledge={(point) => {
          boardView.acknowledgeDevice(device, point);
          boardView.acknowledge(
            entry.alarms.filter((row) => row.point.id === point.id),
          );
        }}
      />
    ) : (
      <AlarmRows rows={entry.alarms} showPoint stateOf={boardView.stateOf} />
    );
  }

  if (!entries.length)
    return (
      <p className="panel">
        {page.name} 尚未放上點位或警報群組，請由工程人員在「圖控」設定。
      </p>
    );

  return (
    <div className="point-board">
      <div className="point-board__toolbar">
        <span className="hint">點選格子查看明細；預覽可在明細中模擬警報。</span>
        <button
          type="button"
          disabled={!boardView.hasSimulation}
          onClick={boardView.resetAll}
        >
          全部恢復
        </button>
      </div>
      <div className="point-board__body">
        {/* 分區依整頁格線排列，可左右並排；內容超出時在分區內捲動 */}
        <div className="board-page">
          {/* 空的分區也保留位置，與編輯畫面一致 */}
          {sections.map((section) => (
            <section
              key={section.id}
              className="board-section"
              style={sectionStyle(section)}
            >
              <h2 className="board-section__title">{section.title}</h2>
              <SectionTiles
                section={section}
                entries={section.entries}
                viewOf={boardView.view}
                cardOf={deviceCard}
                isPending={boardView.isPending}
                selectedKey={selectedKey}
                onSelect={setSelectedKey}
              />
            </section>
          ))}
        </div>
        {selected && (
          <aside className="panel point-board__detail" aria-label="明細">
            <div className="point-board__detail-head">
              <h2>{selected.name}</h2>
              <button type="button" onClick={() => setSelectedKey(undefined)}>
                關閉
              </button>
            </div>
            {selected.kind !== 'group' && (
              <div className="pinned-card">{deviceCard(selected)}</div>
            )}
            {boardView.isPending(selected) && (
              <button
                type="button"
                className="primary"
                onClick={() =>
                  boardView.acknowledge(boardView.view(selected).active)
                }
              >
                確認警報
              </button>
            )}
            <h3>{alarmHeadings[selected.kind]}</h3>
            <AlarmRows
              rows={selected.alarms}
              showPoint={selected.kind !== 'point'}
              stateOf={boardView.stateOf}
              isSimulated={boardView.isSimulated}
              onToggle={boardView.toggleAlarm}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
