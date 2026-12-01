import { useState, type FormEvent } from 'react';
import { jsonPost, request, type Point } from './alarm-api';

export function AlarmRules({ points }: { points: Point[] }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const matching = points.filter((point) =>
    (point.deviceName + ' ' + point.pointName)
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const sources = Object.entries(selected).map(([pointId, value]) => ({
      pointId,
      activeValue: value.trim() === '' ? NaN : Number(value),
    }));
    if (
      !sources.length ||
      sources.some((source) => !Number.isFinite(source.activeValue))
    ) {
      setMessage('請選擇來源，並為每個來源填寫有效的觸發值。');
      return;
    }
    setBusy(true);
    try {
      await request(
        '/api/alarms/rules',
        jsonPost({
          name: data.get('name'),
          category: data.get('category'),
          priority: Number(data.get('priority')),
          pagePath: data.get('pagePath') || null,
          sources,
        }),
      );
      form.reset();
      setSelected({});
      setMessage('警報規則已建立。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '無法建立警報規則。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel" onSubmit={(event) => void save(event)}>
      <h2>建立警報規則</h2>
      <div className="fields">
        <label>
          警報名稱
          <input name="name" required maxLength={160} />
        </label>
        <label>
          系統分類
          <input name="category" required maxLength={80} />
        </label>
        <label>
          優先級
          <select name="priority" defaultValue="3">
            {[5, 4, 3, 2, 1].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          圖控路徑
          <input name="pagePath" placeholder="/graphics/3f" maxLength={256} />
        </label>
      </div>
      <fieldset>
        <legend>來源點位（已選 {Object.keys(selected).length}）</legend>
        <label>
          搜尋設備或點位
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className="source-list">
          {matching.length === 0 && <p>沒有符合的點位。</p>}
          {matching.map((point) => (
            <div className="source-row" key={point.pointId}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={point.pointId in selected}
                  onChange={(event) => {
                    const next = { ...selected };
                    if (event.target.checked) next[point.pointId] = '1';
                    else delete next[point.pointId];
                    setSelected(next);
                  }}
                />
                {point.deviceName} / {point.pointName}
              </label>
              {point.pointId in selected && (
                <label>
                  觸發值
                  <input
                    type="number"
                    step="any"
                    required
                    value={selected[point.pointId]}
                    onChange={(event) =>
                      setSelected({
                        ...selected,
                        [point.pointId]: event.target.value,
                      })
                    }
                  />
                </label>
              )}
            </div>
          ))}
        </div>
      </fieldset>
      <button className="primary" disabled={busy}>
        儲存規則
      </button>
      <p role="status">{message}</p>
    </form>
  );
}
