import { useState } from 'react';
import { PreviewIntercomCard } from '../intercom/PreviewIntercomCard';

import type { PreviewSubsystem } from '../subsystems/preview-subsystems';
import './preview-graphics.css';

export function PreviewGraphic({
  subsystem,
  editing,
}: {
  subsystem: PreviewSubsystem;
  editing: boolean;
}) {
  const key = `scada-preview-position-${subsystem.id}`;
  const [position, setPosition] = useState(() =>
    Number(localStorage.getItem(key) ?? 50),
  );
  const [saved, setSaved] = useState(false);
  const states =
    subsystem.id === 'lighting' ? ['正常', '離線'] : ['正常', '異常', '離線'];

  return (
    <section className="panel">
      <h2>{editing ? '圖控編輯' : '即時圖控'}</h2>
      <div className="diagram">
        <div className="diagram-node" style={{ left: `${position}%` }}>
          <span className="status" data-state={subsystem.state}>
            {subsystem.state}
          </span>
          <strong>{subsystem.asset}</strong>
          <small>{subsystem.unit}</small>
        </div>
      </div>
      {editing && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            localStorage.setItem(key, String(position));
            setSaved(true);
          }}
        >
          <label htmlFor="position">元件水平位置</label>
          <input
            id="position"
            type="range"
            min="20"
            max="80"
            value={position}
            onChange={(event) => {
              setPosition(event.currentTarget.valueAsNumber);
              setSaved(false);
            }}
          />
          <button className="primary">儲存圖控</button>
          <output aria-live="polite">
            {saved ? '已儲存。重新載入監控圖控即可查看。' : ''}
          </output>
        </form>
      )}
      {subsystem.id === 'intercom' && <PreviewIntercomCard />}
      <h3>本頁圖例</h3>
      <ul className="legend">
        {states.map((state) => (
          <li key={state}>
            <span className="status" data-state={state}>
              {state}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
