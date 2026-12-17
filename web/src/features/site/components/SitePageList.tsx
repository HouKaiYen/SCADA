import { useState } from 'react';
import { PagePlanDialog } from './PagePlanDialog';
import { PlanButton } from './PlanButton';
import {
  addFloorRange,
  isBoardPage,
  movePage,
  type SitePage,
} from '../model/site-pages';
import './site-settings.css';

const nameKey = (name: string) => name.trim().toLowerCase();

/** 案場頁面清單：頁面可為樓層、棟別樓層、機房或系統圖，可改名、排序、刪除及新增。 */
export function SitePageList({
  pages,
  errors,
  usersOf,
  onChange,
  allowBoard = false,
}: {
  /** 清單由下到上 */
  pages: readonly SitePage[];
  errors: Readonly<Record<string, string>>;
  /** 回傳配置該頁面的子系統名稱 */
  usersOf: (pageId: string) => string[];
  onChange: (pages: readonly SitePage[]) => void;
  /** 點位總表需要伺服器支援頁面類型；尚未支援時不提供新增 */
  allowBoard?: boolean;
}) {
  const [newName, setNewName] = useState('');
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [message, setMessage] = useState('');
  const [planFloorId, setPlanFloorId] = useState<string>();
  const planFloor = pages.find(({ id }) => id === planFloorId);

  const exists = (name: string) =>
    pages.some((item) => nameKey(item.name) === nameKey(name));

  function rename(id: string, name: string) {
    onChange(pages.map((item) => (item.id === id ? { ...item, name } : item)));
  }

  function remove(floor: SitePage) {
    const users = usersOf(floor.id);
    if (users.length > 0) {
      setMessage(
        `${users.join('、')} 正在使用 ${floor.name}，請先在下方取消勾選。`,
      );
      return;
    }
    onChange(pages.filter((item) => item.id !== floor.id));
    setMessage(`已刪除 ${floor.name}。`);
  }

  function addOne(kind?: 'board') {
    const name = newName.trim();
    if (name === '') return;
    if (exists(name)) {
      setMessage(`${name} 已存在。`);
      return;
    }
    onChange([
      ...pages,
      { id: crypto.randomUUID(), name, ...(kind && { kind }) },
    ]);
    setNewName('');
    setMessage(
      kind
        ? `已新增點位總表 ${name} 至最上方，請在下方勾選使用的子系統。`
        : `已新增 ${name} 至最上方，可用 ↑↓ 調整位置。`,
    );
  }

  function addRange() {
    const result = addFloorRange(pages, rangeFrom, rangeTo, () =>
      crypto.randomUUID(),
    );
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    onChange(result.pages);
    setMessage(
      result.added === 0
        ? '範圍內的頁面都已存在。'
        : `已新增 ${result.added} 頁。`,
    );
  }

  const displayed = [...pages].reverse();
  return (
    <section className="panel wide site-floors" aria-labelledby="site-floors">
      <h2 id="site-floors">頁面</h2>
      <p className="hint">
        頁面可以是樓層、某棟的樓層、機房或系統圖，名稱自由輸入。所有子系統共用這份清單，再於下方勾選各子系統使用的頁面。平面圖在這裡上傳一次，使用該頁的子系統共用；卡片類的頁面可以不放。
        {allowBoard &&
          '「點位總表」不用平面圖，在圖控挑選要列出的點位與警報群組。'}
      </p>
      <ol className="site-floor-list">
        {displayed.map((floor, index) => (
          <li key={floor.id}>
            {isBoardPage(floor) ? (
              <span className="page-kind">點位總表</span>
            ) : (
              <PlanButton
                floor={floor}
                onClick={() => setPlanFloorId(floor.id)}
              />
            )}
            <input
              aria-label={`頁面名稱 ${floor.name}`}
              data-error-path={`pages[${pages.indexOf(floor)}].name`}
              aria-invalid={errors[floor.id] ? true : undefined}
              aria-describedby={
                errors[floor.id] ? `floor-error-${floor.id}` : undefined
              }
              value={floor.name}
              onChange={(event) => rename(floor.id, event.target.value)}
            />
            <button
              type="button"
              aria-label={`${floor.name} 上移`}
              disabled={index === 0}
              onClick={() => onChange(movePage(pages, floor.id, 1))}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={`${floor.name} 下移`}
              disabled={index === displayed.length - 1}
              onClick={() => onChange(movePage(pages, floor.id, -1))}
            >
              ↓
            </button>
            <button type="button" onClick={() => remove(floor)}>
              刪除
            </button>
            {errors[floor.id] && (
              <span className="field-error" id={`floor-error-${floor.id}`}>
                {errors[floor.id]}
              </span>
            )}
          </li>
        ))}
      </ol>
      {pages.length === 0 && <p>尚未建立頁面。</p>}

      <div className="site-floor-add">
        <label>
          新增頁面
          <input
            value={newName}
            placeholder="例如 A棟 3F、冰水系統圖"
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addOne();
              }
            }}
          />
        </label>
        <button
          type="button"
          disabled={newName.trim() === ''}
          onClick={() => addOne()}
        >
          新增
        </button>
        {allowBoard && (
          <button
            type="button"
            disabled={newName.trim() === ''}
            onClick={() => addOne('board')}
          >
            新增為點位總表
          </button>
        )}
      </div>
      <div className="site-floor-add">
        <label>
          批次新增樓層
          <input
            value={rangeFrom}
            placeholder="B3"
            aria-label="批次新增起始樓層"
            onChange={(event) => setRangeFrom(event.target.value)}
          />
        </label>
        <span aria-hidden="true">～</span>
        <input
          value={rangeTo}
          placeholder="12F"
          aria-label="批次新增結束樓層"
          onChange={(event) => setRangeTo(event.target.value)}
        />
        <button type="button" onClick={addRange}>
          新增範圍
        </button>
      </div>
      <p className="hint">
        批次新增接受 B1、2F 這類格式，會依樓層高低自動排入。
      </p>
      <output aria-live="polite">{message}</output>
      {planFloor && (
        <PagePlanDialog
          key={planFloor.id}
          floor={planFloor}
          pages={pages}
          onApply={(next, text) => {
            onChange(next);
            setMessage(`${text}按「儲存案場配置」後生效。`);
          }}
          onClose={() => setPlanFloorId(undefined)}
        />
      )}
    </section>
  );
}
