import type { ModuleTemplate } from '../model/template-from-module';

/** 說明設定檔由哪些設備建立、哪些內容沒有帶入；有多種排列時可改選。 */
export function ModuleTemplateNotes({
  sources,
  selected,
  onSelect,
}: {
  sources: readonly ModuleTemplate[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const { equipment, notes } = sources[selected]!;
  return (
    <div className="template-source">
      {sources.length > 1 && (
        <label>
          以哪些設備建立
          <select
            value={selected}
            onChange={(event) => onSelect(Number(event.target.value))}
          >
            {sources.map((item, index) => (
              <option key={item.equipment[0]} value={index}>
                {item.equipment[0]}
                {item.equipment.length > 1 && ` 等 ${item.equipment.length} 台`}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="hint">
        由「{equipment[0]}」
        {equipment.length > 1 && `等 ${equipment.length} 台設備`}
        建立，原本的設備不變。不含
        IP、頁面、設備圖示、卡片排列、照明調光與色溫、警報跳頁與攝影機。
      </p>
      {notes.length > 0 && (
        <ul className="template-notes" aria-label="請確認">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
