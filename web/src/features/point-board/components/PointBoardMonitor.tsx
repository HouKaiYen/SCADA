import { useAlarmGroups } from '@/features/alarms';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DeviceCard } from '@/shared/floor-plan';
import type { SitePage } from '@/features/site';
import { useEquipmentData } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { pointBoardQuery, type StoredBoard } from '../api/point-board-api';
import { AlarmRows } from './AlarmRows';
import {
  boardContent,
  loadBoardContext,
  resolveItem,
  type BoardEntry,
} from '../model/board-context';
import { sectionStyle } from '../model/board-layout';
import { SectionTiles } from './SectionTiles';
import { useBoardView } from '../hooks/use-board-view';
import './point-board.css';

const alarmHeadings = {
  group: '群組內的警報',
  equipment: '此設備的警報',
  point: '此點位的警報',
} as const;

/** 監控區點位總表：依格線排列；點選格子在旁邊看明細、確認警報，卡片模式直接操作。 */
export function PointBoardMonitor(props: {
  subsystemId: string;
  page: SitePage;
}) {
  const query = useQuery({
    ...pointBoardQuery(props.subsystemId, props.page.id),
    // 圖控換頁時已先讀取，掛載時不重複請求；內容變更時由圖控通知重讀
    refetchOnMount: false,
  });
  if (query.data) return <MonitoredBoard {...props} stored={query.data} />;
  return query.isError ? (
    <LoadError
      what="點位總表"
      error={query.error}
      onRetry={() => void query.refetch()}
    />
  ) : (
    <LoadingBlock what="點位總表" minHeight={200} />
  );
}

function MonitoredBoard({
  subsystemId,
  page,
  stored,
}: {
  subsystemId: string;
  page: SitePage;
  stored: StoredBoard;
}) {
  const data = useEquipmentData();
  const groups = useAlarmGroups().data;
  // 每次推送讀值都會重新繪製；設備、群組與總表內容沒變時沿用
  const { context, sections } = useMemo(() => {
    // 群組讀到或改變時重算；內容由 loadBoardContext 取用
    void groups;
    const loaded = loadBoardContext(data);
    return {
      context: loaded,
      sections: boardContent(loaded, subsystemId, stored).map((section) => ({
        ...section,
        entries: section.items.flatMap(
          (item) => resolveItem(loaded, item) ?? [],
        ),
      })),
    };
  }, [data, groups, stored, subsystemId]);
  const entries = sections.flatMap((section) => section.entries);
  const boardView = useBoardView(context, entries);
  const [selectedKey, setSelectedKey] = useState<string>();
  const selected = entries.find(({ key }) => key === selectedKey);
  const pending = selected ? boardView.view(selected).pending : [];

  function deviceCard(entry: BoardEntry) {
    const { device } = boardView.view(entry);
    return device ? (
      <DeviceCard
        device={device}
        onAcknowledge={
          boardView.acknowledgeDevice &&
          ((point) => boardView.acknowledgeDevice?.(device, point))
        }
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
      {boardView.controlNotice}
      <div className="point-board__toolbar">
        <span className="hint">點選格子查看明細。</span>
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
            {pending.length > 0 && boardView.acknowledge && (
              <button
                type="button"
                className="primary"
                disabled={boardView.isSending(pending)}
                onClick={() => boardView.acknowledge?.(pending)}
              >
                確認警報
              </button>
            )}
            {pending.length > 0 && boardView.hasFailed(pending) && (
              <p className="field-error" role="alert">
                確認失敗，請再試一次。
              </p>
            )}
            <h3>{alarmHeadings[selected.kind]}</h3>
            <AlarmRows
              rows={selected.alarms}
              showPoint={selected.kind !== 'point'}
              stateOf={boardView.stateOf}
            />
          </aside>
        )}
      </div>
    </div>
  );
}
