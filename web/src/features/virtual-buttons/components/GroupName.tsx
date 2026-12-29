import { useState } from 'react';

/** 名稱；離開欄位才儲存，空白或同名時留在畫面上並說明。 */
export function GroupName({
  name: stored,
  taken,
  disabled,
  onChange,
}: {
  name: string;
  taken: (name: string) => boolean;
  disabled: boolean;
  onChange: (name: string) => void;
}) {
  const [name, setName] = useState(stored);
  const text = name.trim();
  const duplicate = taken(text);
  return (
    <label className="control-groups__name">
      名稱
      <input
        value={name}
        maxLength={30}
        disabled={disabled}
        aria-invalid={duplicate || !text}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (text && !duplicate && text !== stored) onChange(text);
        }}
      />
      {duplicate && (
        <span role="alert" className="field-error">
          已有同名群組
        </span>
      )}
    </label>
  );
}
