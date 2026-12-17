import { useState, type PointerEvent } from 'react';
import { moveTo } from '@/shared/lib';
import { EquipmentIcon } from '@/shared/ui';
import { hasPages, subsystemIcon } from '@/features/subsystems';
import {
  isBoardPage,
  setPageBlock,
  togglePageColumn,
  toggleSubsystemPage,
  toggleSubsystemRow,
  type SitePage,
  type SubsystemPages,
} from '../model/site-pages';
import './site-settings.css';

type SubsystemRow = { readonly id: string; readonly name: string };

type Cell = { readonly row: number; readonly column: number };
/** 拖曳塗選的範圍；起點原本未選則整框選取，已選則整框取消。 */
type Paint = { from: Cell; to: Cell; selected: boolean };

const between = (value: number, a: number, b: number) =>
  value >= Math.min(a, b) && value <= Math.max(a, b);

const inPaint = ({ from, to }: Paint, row: number, column: number) =>
  between(row, from.row, to.row) && between(column, from.column, to.column);

function cellAt(table: Element | null, x: number, y: number): Cell | undefined {
  const cell = document
    .elementFromPoint(x, y)
    ?.closest<HTMLElement>('td[data-column]');
  if (!cell || !table?.contains(cell)) return undefined;
  return { row: Number(cell.dataset.row), column: Number(cell.dataset.column) };
}

/** 子系統 × 頁面的選取矩陣，可拖曳塗選；頁面欄由左到右對應清單由下到上。 */
export function SubsystemPageMatrix({
  pages,
  subsystems,
  subsystemPages,
  enabled,
  errors,
  onPagesChange,
  onEnabledChange,
  onOrderChange,
}: {
  pages: readonly SitePage[];
  subsystems: readonly SubsystemRow[];
  subsystemPages: SubsystemPages;
  enabled: Readonly<Record<string, boolean>>;
  errors: Readonly<Record<string, string>>;
  onPagesChange: (value: SubsystemPages) => void;
  onEnabledChange: (id: string, value: boolean) => void;
  /** 子系統 id，依新的顯示順序 */
  onOrderChange: (ids: string[]) => void;
}) {
  // 沒有平面圖頁面的子系統（能源管理）不參與頁面配置
  const enabledIds = subsystems
    .filter((item) => enabled[item.id] && hasPages(item.id))
    .map((item) => item.id);
  const [paint, setPaint] = useState<Paint>();
  const [rowDrag, setRowDrag] = useState<{ id: string; over: number }>();
  const ids = subsystems.map((item) => item.id);

  function moveRow(id: string, to: number) {
    if (to >= 0 && to < ids.length && ids.indexOf(id) !== to)
      onOrderChange(moveTo(ids, id, to));
  }

  /** 由把手拖曳整列，放開時移到所在列的位置。 */
  function startRowDrag(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0) return;
    const table = event.currentTarget.closest('table');
    const listeners = new AbortController();
    const { signal } = listeners;
    let over = ids.indexOf(id);
    const finish = () => {
      listeners.abort();
      setRowDrag(undefined);
    };
    setRowDrag({ id, over });
    window.addEventListener(
      'pointermove',
      (move) => {
        const row = document
          .elementFromPoint(move.clientX, move.clientY)
          ?.closest<HTMLElement>('tr[data-row]');
        if (!row || !table?.contains(row)) return;
        over = Number(row.dataset.row);
        setRowDrag({ id, over });
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      () => {
        finish();
        moveRow(id, over);
      },
      { signal },
    );
    window.addEventListener('pointercancel', finish, { signal });
    window.addEventListener(
      'keydown',
      (key) => {
        if (key.key === 'Escape') finish();
      },
      { signal },
    );
  }

  /** 只處理滑鼠跨格拖曳；單格點選、觸控與鍵盤由原生 checkbox 處理。 */
  function startPaint(
    event: PointerEvent<HTMLTableCellElement>,
    from: Cell,
    selected: boolean,
  ) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const table = event.currentTarget.closest('table');
    const listeners = new AbortController();
    const { signal } = listeners;
    let current: Paint = { from, to: from, selected };
    const finish = () => {
      listeners.abort();
      setPaint(undefined);
    };
    window.addEventListener(
      'pointermove',
      (move) => {
        const to = cellAt(table, move.clientX, move.clientY);
        if (!to) return;
        if (to.row === current.to.row && to.column === current.to.column)
          return;
        current = { ...current, to };
        setPaint(current);
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      () => {
        finish();
        const { to } = current;
        if (to.row === from.row && to.column === from.column) return;
        onPagesChange(
          setPageBlock(
            subsystemPages,
            subsystems
              .filter(
                (item, row) =>
                  enabled[item.id] &&
                  hasPages(item.id) &&
                  between(row, from.row, to.row),
              )
              .map((item) => item.id),
            pages
              .filter((_, column) => between(column, from.column, to.column))
              .map((item) => item.id),
            selected,
            pages,
          ),
        );
      },
      { signal },
    );
    window.addEventListener('pointercancel', finish, { signal });
    window.addEventListener(
      'keydown',
      (key) => {
        if (key.key === 'Escape') finish();
      },
      { signal },
    );
  }

  return (
    <section className="panel wide" aria-labelledby="subsystem-floors">
      <h2 id="subsystem-floors">子系統頁面配置</h2>
      <p className="hint">
        按住滑鼠拖曳可一次選取或取消多格，按 Esc
        放棄。點頁面標題切換所有已啟用子系統的該頁，點子系統名稱切換它的所有頁面。拖曳左側
        ⠿ 可調整子系統順序，儲存後導覽、清單與選單都依此排列。
      </p>
      <div className="floor-matrix-scroll">
        <table className="floor-matrix">
          <thead>
            <tr>
              <th scope="col">子系統</th>
              <th scope="col">啟用</th>
              {pages.map((floor) => (
                <th scope="col" key={floor.id}>
                  <button
                    type="button"
                    disabled={enabledIds.length === 0}
                    aria-label={`切換所有已啟用子系統的 ${floor.name}`}
                    onClick={() =>
                      onPagesChange(
                        togglePageColumn(
                          subsystemPages,
                          floor.id,
                          enabledIds,
                          pages,
                        ),
                      )
                    }
                  >
                    {floor.name}
                    {isBoardPage(floor) && (
                      <small className="floor-matrix__kind">點位總表</small>
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {subsystems.map((subsystem, row) => {
              const active = enabled[subsystem.id] ?? false;
              const paged = hasPages(subsystem.id);
              const selected = subsystemPages[subsystem.id] ?? [];
              const error = errors[subsystem.id];
              return (
                <tr
                  key={subsystem.id}
                  data-row={row}
                  data-disabled={!active || undefined}
                  data-dragged={rowDrag?.id === subsystem.id || undefined}
                  data-drop={
                    rowDrag && rowDrag.over === row
                      ? row < ids.indexOf(rowDrag.id)
                        ? 'before'
                        : row > ids.indexOf(rowDrag.id)
                          ? 'after'
                          : undefined
                      : undefined
                  }
                >
                  <th
                    scope="row"
                    data-error-path={`subsystems[${row}].pageIds`}
                    tabIndex={-1}
                  >
                    <div className="matrix-row-head">
                      <button
                        type="button"
                        className="matrix-row-handle"
                        aria-label={`調整${subsystem.name}的順序，第 ${row + 1} 項，可用上下鍵移動`}
                        title="拖曳調整順序"
                        onPointerDown={(event) =>
                          startRowDrag(event, subsystem.id)
                        }
                        onKeyDown={(event) => {
                          const step =
                            event.key === 'ArrowUp'
                              ? -1
                              : event.key === 'ArrowDown'
                                ? 1
                                : 0;
                          if (!step) return;
                          event.preventDefault();
                          moveRow(subsystem.id, row + step);
                        }}
                      >
                        ⠿
                      </button>
                      <button
                        type="button"
                        disabled={!active || !paged}
                        aria-label={`切換${subsystem.name}的所有頁面`}
                        aria-describedby={
                          error ? `subsystem-error-${subsystem.id}` : undefined
                        }
                        onClick={() =>
                          onPagesChange(
                            toggleSubsystemRow(
                              subsystemPages,
                              subsystem.id,
                              pages,
                            ),
                          )
                        }
                      >
                        <EquipmentIcon kind={subsystemIcon(subsystem.id)} />
                        {subsystem.name}
                      </button>
                      {error && (
                        <span
                          className="field-error"
                          id={`subsystem-error-${subsystem.id}`}
                        >
                          {error}
                        </span>
                      )}
                    </div>
                  </th>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`啟用${subsystem.name}`}
                      checked={active}
                      onChange={(event) =>
                        onEnabledChange(subsystem.id, event.target.checked)
                      }
                    />
                  </td>
                  {!paged && (
                    <td
                      className="page-cell page-cell--none"
                      colSpan={pages.length}
                    >
                      沒有平面圖頁面，以卡片顯示
                    </td>
                  )}
                  {paged &&
                    pages.map((floor, column) => {
                      const checked = selected.includes(floor.id);
                      const painting =
                        active && paint && inPaint(paint, row, column);
                      return (
                        <td
                          key={floor.id}
                          className="page-cell"
                          data-row={row}
                          data-column={column}
                          data-selected={
                            (painting ? paint.selected : checked) || undefined
                          }
                          data-painting={painting || undefined}
                          onPointerDown={
                            active
                              ? (event) =>
                                  startPaint(event, { row, column }, !checked)
                              : undefined
                          }
                        >
                          <input
                            type="checkbox"
                            aria-label={`${subsystem.name} ${floor.name}`}
                            disabled={!active}
                            checked={checked}
                            onChange={() =>
                              onPagesChange(
                                toggleSubsystemPage(
                                  subsystemPages,
                                  subsystem.id,
                                  floor.id,
                                  pages,
                                ),
                              )
                            }
                          />
                        </td>
                      );
                    })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
