import { useState } from 'react';
import {
  rawToKelvin,
  rawToPercent,
  type LightingDimmer,
} from '../model/lighting';

type Props = {
  dimmer: LightingDimmer;
  onSet: (id: string, value: number) => void;
  /** 在設備卡片內，不重複顯示設備名稱 */
  compact?: boolean;
};

const Name = ({ dimmer, compact }: Pick<Props, 'dimmer' | 'compact'>) => (
  <span className="lighting-preview__dimmer-name">
    <strong>{dimmer.name}</strong>
    {!compact && <small>{dimmer.equipment}</small>}
  </span>
);

const levelText = (dimmer: LightingDimmer, value: number) =>
  dimmer.kelvin
    ? `${rawToKelvin(dimmer, value)}K`
    : `${rawToPercent(dimmer, value)}%`;

/** 沒有控制權限時只顯示目前的亮度、色溫或檔位。 */
function DimmerReading({ dimmer, compact }: Pick<Props, 'dimmer' | 'compact'>) {
  const step = dimmer.steps.find(({ code }) => code === dimmer.value);
  const text =
    dimmer.kind === 'stepless'
      ? levelText(dimmer, dimmer.value)
      : step?.text || String(dimmer.value);
  return (
    <div className="lighting-preview__dimmer">
      <Name dimmer={dimmer} compact={compact} />
      <output>{dimmer.online ? text : '離線'}</output>
    </div>
  );
}

/** 無段調光：拖曳滑桿，放開或按方向鍵後送出，拖曳中只顯示數值。 */
function SteplessDimmer({ dimmer, onSet, compact }: Props) {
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
        <Name dimmer={dimmer} compact={compact} />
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
        <output>{dimmer.online ? levelText(dimmer, shown) : '離線'}</output>
      </label>
    </div>
  );
}

/** 按鍵調光：每個檔位一個按鈕，目前的檔位反白。 */
function StepsDimmer({ dimmer, onSet, compact }: Props) {
  return (
    <div className="lighting-preview__dimmer lighting-preview__dimmer--steps">
      <Name dimmer={dimmer} compact={compact} />
      <div
        className="lighting-preview__steps"
        role="group"
        aria-label={`${dimmer.equipment} ${dimmer.name}`}
      >
        {dimmer.steps.map(({ code, text, kelvin }) => (
          <button
            key={code}
            title={kelvin ? `${kelvin}K` : undefined}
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

/** 調光控制：無段為滑桿，按鍵為幾個檔位按鈕。 */
export function DimmerControl(props: Props) {
  if (props.dimmer.readOnly) return <DimmerReading {...props} />;
  return props.dimmer.kind === 'stepless' ? (
    <SteplessDimmer {...props} />
  ) : (
    <StepsDimmer {...props} />
  );
}
