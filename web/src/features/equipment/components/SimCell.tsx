import { codeLabel } from '../model/code-radix';
import { multiStates, radixOf, type IoPoint } from '../model/equipment';
import {
  displayValue,
  isAlarm,
  isBinary,
  isSimulated,
  simValue,
  type SimEntry,
  type Simulation,
} from '../model/simulation';
import { demoReadings } from '../api/equipment-store';
import './equipment.css';

/** 點位表的「模擬」欄：逐點位設定模擬值或離線，供預覽使用。 */
export function SimCell({
  point,
  sim,
  moduleOnline,
  armed = true,
  onChange,
  onReset,
}: {
  point: IoPoint;
  sim: Simulation;
  moduleOnline: boolean;
  /** 所屬警報開關是否開啟 */
  armed?: boolean;
  onChange: (entry: SimEntry) => void;
  onReset: () => void;
}) {
  const name = point.pointName || '（未命名）';
  const value = simValue(point, sim, demoReadings);
  const simulated = isSimulated(point, sim);
  const offline = sim[point.id]?.offline === true || !moduleOnline;
  const alarm = !offline && isAlarm(point, value, armed);

  const control = (() => {
    if (point.writable) return <span className="hint">操作卡片開關</span>;
    if (isBinary(point)) {
      const on = Number(value) === 1;
      return (
        <button
          type="button"
          className="sim-toggle"
          aria-pressed={on}
          aria-label={`模擬 ${name}：${displayValue(point, value)}，點選切換`}
          disabled={offline}
          onClick={() => onChange({ value: on ? 0 : 1 })}
        >
          {displayValue(point, value)}（{on ? 1 : 0}）
        </button>
      );
    }
    const states = multiStates(point);
    if (states)
      return (
        <select
          className="sim-input"
          aria-label={`模擬 ${name} 代碼`}
          value={String(value)}
          disabled={offline}
          onChange={(event) => onChange({ value: event.target.value })}
        >
          {states.map((row) => (
            <option key={row.code} value={row.code}>
              {codeLabel(row.code, radixOf(point.decode))}｜{row.text}
            </option>
          ))}
        </select>
      );
    return (
      <input
        className="sim-input"
        aria-label={`模擬 ${name} 數值`}
        inputMode="decimal"
        value={String(value)}
        disabled={offline}
        onChange={(event) => {
          const next = event.target.value;
          if (next === '' || next === '-') return onChange({ value: next });
          const number = Number(next);
          if (Number.isFinite(number)) onChange({ value: next });
        }}
      />
    );
  })();

  return (
    <div
      className="sim-cell"
      data-alarm={alarm || undefined}
      data-simulated={simulated || undefined}
    >
      {control}
      {point.writable ? null : simulated ? (
        <button
          type="button"
          className="sim-reset"
          aria-label={`${name} 模擬中，還原為實際值`}
          title="模擬中，按下還原為實際值"
          onClick={onReset}
        >
          模擬 ↺
        </button>
      ) : (
        <span className="sim-tag">實際</span>
      )}
      <label className="sim-offline">
        <input
          type="checkbox"
          aria-label={`${name} 模擬離線`}
          checked={offline}
          disabled={!moduleOnline}
          title={moduleOnline ? undefined : '模組目前通訊中斷'}
          onChange={(event) => onChange({ offline: event.target.checked })}
        />
        離線
      </label>
      <span
        className="sim-alarm"
        role={alarm ? 'status' : undefined}
        aria-hidden={alarm ? undefined : true}
        title={alarm ? '警報' : undefined}
      >
        {alarm ? '⚠' : ''}
      </span>
    </div>
  );
}
