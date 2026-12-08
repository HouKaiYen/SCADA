import { useState } from 'react';
import { addFloorRange, moveFloor, type SiteFloor } from './site-floors';
import './site-settings.css';

const nameKey = (name: string) => name.trim().toLowerCase();

/** 案場樓層清單：由高到低顯示，可改名、排序、刪除及新增。 */
export function SiteFloorList({
  floors,
  errors,
  usersOf,
  onChange,
}: {
  /** 由低到高 */
  floors: readonly SiteFloor[];
  errors: Readonly<Record<string, string>>;
  /** 回傳配置該樓層的子系統名稱 */
  usersOf: (floorId: string) => string[];
  onChange: (floors: readonly SiteFloor[]) => void;
}) {
  const [newName, setNewName] = useState('');
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [message, setMessage] = useState('');

  const exists = (name: string) =>
    floors.some((item) => nameKey(item.name) === nameKey(name));

  function rename(id: string, name: string) {
    onChange(floors.map((item) => (item.id === id ? { ...item, name } : item)));
  }

  function remove(floor: SiteFloor) {
    const users = usersOf(floor.id);
    if (users.length > 0) {
      setMessage(
        `${users.join('、')} 正在使用 ${floor.name}，請先在下方取消勾選。`,
      );
      return;
    }
    onChange(floors.filter((item) => item.id !== floor.id));
    setMessage(`已刪除 ${floor.name}。`);
  }

  function addOne() {
    const name = newName.trim();
    if (name === '') return;
    if (exists(name)) {
      setMessage(`${name} 已存在。`);
      return;
    }
    onChange([...floors, { id: crypto.randomUUID(), name }]);
    setNewName('');
    setMessage(`已新增 ${name} 至最上層，可用 ↑↓ 調整位置。`);
  }

  function addRange() {
    const result = addFloorRange(floors, rangeFrom, rangeTo, () =>
      crypto.randomUUID(),
    );
    if (!result.ok) {
      setMessage(result.error);
      return;
    }
    onChange(result.floors);
    setMessage(
      result.added === 0
        ? '範圍內的樓層都已存在。'
        : `已新增 ${result.added} 層。`,
    );
  }

  const displayed = [...floors].reverse();
  return (
    <section className="panel wide site-floors" aria-labelledby="site-floors">
      <h2 id="site-floors">案場樓層</h2>
      <ol className="site-floor-list">
        {displayed.map((floor, index) => (
          <li key={floor.id}>
            <input
              aria-label={`樓層名稱 ${floor.name}`}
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
              onClick={() => onChange(moveFloor(floors, floor.id, 1))}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={`${floor.name} 下移`}
              disabled={index === displayed.length - 1}
              onClick={() => onChange(moveFloor(floors, floor.id, -1))}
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
      {floors.length === 0 && <p>尚未建立樓層。</p>}

      <div className="site-floor-add">
        <label>
          新增樓層
          <input
            value={newName}
            placeholder="例如 M1、RF、PH"
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addOne();
              }
            }}
          />
        </label>
        <button type="button" disabled={newName.trim() === ''} onClick={addOne}>
          新增
        </button>
      </div>
      <div className="site-floor-add">
        <label>
          批次新增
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
    </section>
  );
}
