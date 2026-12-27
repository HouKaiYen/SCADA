import { useState } from 'react';

/** 位址備註：輸入途中只留在欄位裡，離開欄位或按 Enter 才儲存一次。 */
export function NoteInput({
  label,
  note,
  onSave,
}: {
  label: string;
  note: string;
  onSave: (note: string) => void;
}) {
  // 尚未儲存的文字；沒有輸入時跟著伺服器
  const [text, setText] = useState<string>();
  return (
    <input
      aria-label={label}
      value={text ?? note}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        if (text !== undefined && text !== note) onSave(text);
        setText(undefined);
      }}
      onKeyDown={(event) => {
        // 注音等輸入法選字時的 Enter 不算完成
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
    />
  );
}
