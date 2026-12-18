import { useState } from 'react';
import type { LightingDimmer } from '../model/lighting';

/** 無段調光：拖曳滑桿，放開或按方向鍵後送出，拖曳中只顯示數值。 */
function SteplessDimmer({
  dimmer,
  onSet,
}: {
  dimmer: LightingDimmer;
  onSet: (id: string, value: number) => void;
}) {
  const [draft, setDraft] = useState<number>();
  const shown = draft ?? dimmer.value;
  const commit = () => {
    if (draft === undefined) return;
    onSet(dimmer.id, draft);
    setDraft(undefined);
  };
  return (
    <div className="lighting-preview__dimmer">
      <label>
        <span className="lighting-preview__dimmer-name">
          <strong>{dimmer.name}</strong>
          <small>{dimmer.equipment}</small>
        </span>
        <input
          type="range"
          min={dimmer.min}
          max={dimmer.max}
          step={1}
          value={shown}
          disabled={!dimmer.online}
          aria-label={`${dimmer.equipment} ${dimmer.name}`}
          onChange={(event) => setDraft(Number(event.currentTarget.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
        <output>{dimmer.online ? `${shown}${dimmer.unit}` : '離線'}</output>
      </label>
    </div>
  );
}

/** 按鍵調光：每個檔位一個按鈕，目前的檔位反白。 */
function StepsDimmer({
  dimmer,
  onSet,
}: {
  dimmer: LightingDimmer;
  onSet: (id: string, value: number) => void;
}) {
  return (
    <div className="lighting-preview__dimmer">
      <span className="lighting-preview__dimmer-name">
        <strong>{dimmer.name}</strong>
        <small>{dimmer.equipment}</small>
      </span>
      <div
        className="lighting-preview__steps"
        role="group"
        aria-label={`${dimmer.equipment} ${dimmer.name}`}
      >
        {dimmer.steps.map(({ code, text }) => (
          <button
            key={code}
            type="button"
            aria-pressed={dimmer.value === code}
            disabled={!dimmer.online}
            onClick={() => onSet(dimmer.id, code)}
          >
            {text || String(code)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LightingDimmers({
  dimmers,
  onSet,
}: {
  dimmers: readonly LightingDimmer[];
  onSet: (id: string, value: number) => void;
}) {
  if (dimmers.length === 0) return null;
  return (
    <div role="group" aria-label="照明調光">
      <h3 className="lighting-preview__controls-title">調光</h3>
      {dimmers.map((dimmer) =>
        dimmer.kind === 'stepless' ? (
          <SteplessDimmer key={dimmer.id} dimmer={dimmer} onSet={onSet} />
        ) : (
          <StepsDimmer key={dimmer.id} dimmer={dimmer} onSet={onSet} />
        ),
      )}
    </div>
  );
}
