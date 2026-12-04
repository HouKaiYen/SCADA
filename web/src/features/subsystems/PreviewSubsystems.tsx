import { useState } from 'react';
import { subsystems } from '../graphics/PreviewGraphics';

export function isConfigured(id: string) {
  return localStorage.getItem(`scada-preview-subsystem-${id}`) !== 'disabled';
}

export function PreviewSubsystemSettings() {
  const [saved, setSaved] = useState(false);
  return (
    <section className="panel">
      <h2>配置此案場的子系統</h2>
      <form
        onChange={() => setSaved(false)}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          for (const item of subsystems) {
            localStorage.setItem(
              `scada-preview-subsystem-${item.id}`,
              form.has(item.id) ? 'enabled' : 'disabled',
            );
          }
          setSaved(true);
        }}
      >
        {subsystems.map((item) => (
          <label className="check-row" key={item.id}>
            <input
              type="checkbox"
              name={item.id}
              defaultChecked={isConfigured(item.id)}
            />
            {item.name}
          </label>
        ))}
        <button className="primary">儲存案場配置</button>
        <output aria-live="polite">
          {saved ? '已儲存。監控總覽將依配置顯示。' : ''}
        </output>
      </form>
    </section>
  );
}
