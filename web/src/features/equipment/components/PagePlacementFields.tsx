import { useEffect, useRef, useState } from 'react';
import {
  hasEquipmentPlan,
  isPrimary,
  placedOn,
  setPlaced,
  type BoardItemRef,
  type BoardPlacement,
} from '../model/equipment-pages';
import { isBoardHome } from '../model/home-page';
import type { Equipment, Point, PagePlacement } from '../model/equipment';
import { siteInfo } from '../model/point-shared';
import { boardPages, type BoardPageRef, type SitePage } from '@/features/site';
import './page-placement.css';

/** 每個已啟用子系統一列：可放標記的平面圖頁與點位總表。 */
type PlacementRow = {
  readonly subsystemId: string;
  readonly name: string;
  readonly plans: readonly SitePage[];
  readonly boards: readonly BoardPageRef[];
};

function placementRows(allowPlan: boolean): PlacementRow[] {
  const site = siteInfo();
  const boards = boardPages();
  return site.enabledSubsystems
    .map(({ id, name }) => ({
      subsystemId: id,
      name,
      plans: allowPlan && hasEquipmentPlan(id) ? site.pagesOf(id) : [],
      boards: boards.filter((ref) => ref.subsystemId === id),
    }))
    .filter(({ plans, boards: own }) => plans.length + own.length > 0);
}

type Target = {
  /** 設備的所在頁面；點位沒有 */
  readonly primary?: Pick<Equipment, 'subsystemId' | 'pageId'>;
  readonly placements?: readonly PagePlacement[];
  readonly item: BoardItemRef;
};

/** 目前出現的頁面名稱，依子系統順序。 */
function shownNames(
  rows: readonly PlacementRow[],
  target: Target,
  boardPlacement: BoardPlacement,
) {
  return rows.flatMap(({ subsystemId, name, plans, boards }) => [
    ...plans
      .filter((page) =>
        placedOn(
          { ...target.primary, placements: target.placements },
          { subsystemId, pageId: page.id },
        ),
      )
      .map((page) => `${name}｜${page.name}`),
    ...boards
      .filter((ref) => boardPlacement.shows(ref, target.item))
      .map((ref) => `${name}｜${ref.page.name}`),
  ]);
}

function PlacementDialog({
  title,
  rows,
  target,
  onPlacementsChange,
  onClose,
  boardPlacement,
}: {
  title: string;
  rows: readonly PlacementRow[];
  target: Target;
  boardPlacement: BoardPlacement;
  onPlacementsChange: (placements: readonly PagePlacement[]) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function setBoard(ref: BoardPageRef, shown: boolean) {
    setSaving(true);
    setError('');
    try {
      await boardPlacement.setShows(ref, target.item, shown);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '儲存失敗');
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="page-plan-dialog placement-dialog"
      aria-labelledby="placement-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="page-plan-body">
        <h3 id="placement-title">{title} 出現的頁面</h3>
        <p className="hint">
          可放到任何子系統的平面圖頁或點位總表，勾選後立即生效。點位總表的分區與順序在「圖控」調整。
        </p>
        {rows.length === 0 ? (
          <p>尚無可放置的頁面，請先在「子系統及頁面」設定。</p>
        ) : (
          <table className="placement-table">
            <tbody>
              {rows.map(({ subsystemId, name, plans, boards }) => (
                <tr key={subsystemId}>
                  <th scope="row">{name}</th>
                  <td>
                    {plans.map((page) => {
                      const at = { subsystemId, pageId: page.id };
                      const primary =
                        !!target.primary && isPrimary(target.primary, at);
                      return (
                        <label key={page.id}>
                          <input
                            type="checkbox"
                            aria-label={`${name} ${page.name}`}
                            checked={
                              primary ||
                              placedOn({ placements: target.placements }, at)
                            }
                            disabled={primary}
                            onChange={(event) =>
                              onPlacementsChange(
                                setPlaced(
                                  target.placements,
                                  at,
                                  event.currentTarget.checked,
                                ),
                              )
                            }
                          />
                          {page.name}
                          {primary && <small>所在頁面</small>}
                        </label>
                      );
                    })}
                    {boards.map((ref) => (
                      <label key={ref.page.id} className="placement-board">
                        <input
                          type="checkbox"
                          aria-label={`${name} ${ref.page.name}`}
                          checked={boardPlacement.shows(ref, target.item)}
                          disabled={saving || !boardPlacement.ready(ref)}
                          onChange={(event) =>
                            void setBoard(ref, event.currentTarget.checked)
                          }
                        />
                        {ref.page.name}
                        <small>點位總表</small>
                        {target.primary &&
                          isPrimary(target.primary, {
                            subsystemId,
                            pageId: ref.page.id,
                          }) && <small>所在頁面</small>}
                      </label>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="button"
          className="primary"
          onClick={() => dialog.current?.close()}
        >
          完成
        </button>
      </div>
    </dialog>
  );
}

/** 一行摘要＋設定按鈕，在彈出視窗中勾選。 */
function PlacementField({
  title,
  target,
  allowPlan,
  onPlacementsChange,
  boardPlacement,
}: {
  title: string;
  target: Target;
  allowPlan: boolean;
  boardPlacement: BoardPlacement;
  onPlacementsChange: (placements: readonly PagePlacement[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const rows = placementRows(allowPlan);
  const names = shownNames(rows, target, boardPlacement);
  const summary =
    names.length > 4
      ? `${names.slice(0, 4).join('、')} 等 ${names.length} 頁`
      : names.join('、');
  return (
    <div className="page-placement">
      <span className="page-placement__label">出現的頁面</span>
      <span className="page-placement__summary">
        {summary || '尚未放上任何頁面'}
      </span>
      <button type="button" onClick={() => setOpen(true)}>
        設定（{names.length}）
      </button>
      {open && (
        <PlacementDialog
          title={title}
          rows={rows}
          target={target}
          onPlacementsChange={onPlacementsChange}
          onClose={() => setOpen(false)}
          boardPlacement={boardPlacement}
        />
      )}
    </div>
  );
}

/** 設備：所在頁面固定，可另外放到任何子系統的平面圖頁與點位總表。所在頁面是點位總表的設備不畫在平面圖，只能放上點位總表。 */
export function EquipmentPagesField({
  equipment,
  onPlacementsChange,
  boardPlacement,
}: {
  equipment: Equipment;
  boardPlacement: BoardPlacement;
  onPlacementsChange: (placements: readonly PagePlacement[]) => void;
}) {
  return (
    <PlacementField
      title={equipment.name}
      target={{
        primary: equipment,
        placements: equipment.placements,
        item: { kind: 'equipment', id: equipment.id },
      }}
      allowPlan={!isBoardHome(equipment)}
      onPlacementsChange={onPlacementsChange}
      boardPlacement={boardPlacement}
    />
  );
}

/** 點位：另外以單點標記放上平面圖頁，或放上點位總表。可控制的點位不在卡片上，只能放上點位總表。 */
export function PointPagesField({
  equipment,
  point,
  onPlacementsChange,
  boardPlacement,
}: {
  /** 點位所屬設備 */
  equipment: Equipment;
  point: Point;
  boardPlacement: BoardPlacement;
  onPlacementsChange: (placements: readonly PagePlacement[]) => void;
}) {
  return (
    <PlacementField
      title={point.pointName || '（未命名）'}
      target={{
        placements: point.placements,
        item: { kind: 'point', id: point.id },
      }}
      allowPlan={!point.writable && !isBoardHome(equipment)}
      onPlacementsChange={onPlacementsChange}
      boardPlacement={boardPlacement}
    />
  );
}
