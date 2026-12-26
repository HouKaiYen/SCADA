import {
  addHole,
  removeHole,
  type Light,
  type LightingSwitch,
} from '../model/lighting';

/** 燈具清單；選取的燈具展開名稱與刪除。 */
export function LightList({
  lights,
  selectedIds,
  orphanTargets,
  onSelect,
  onChange,
  onRemove,
}: {
  lights: readonly Light[];
  /** 只選一個時展開它的設定，選取多個時只標示 */
  selectedIds: readonly string[];
  /** 原開關已移除的燈具可改放到這些開關底下 */
  orphanTargets?: readonly LightingSwitch[];
  /** adding：按住 Shift 或 Ctrl，加入或移除而不是改選 */
  onSelect: (id: string, adding: boolean) => void;
  /** step 相同的連續變更算同一步 */
  onChange: (light: Light, step?: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <ul className="light-editor__list">
      {lights.map((light) => {
        const kind = light.kind === 'area' ? '區域' : '點燈';
        const selected = selectedIds.includes(light.id);
        if (!selected || selectedIds.length > 1)
          return (
            <li key={light.id} data-light-id={light.id}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={(event) =>
                  onSelect(light.id, event.shiftKey || event.ctrlKey)
                }
              >
                <span>
                  {light.id} {light.name}
                </span>
                <small>{kind}</small>
              </button>
            </li>
          );
        return (
          <li key={light.id} className="light-item" data-light-id={light.id}>
            <label>
              {light.id} {kind}名稱
              <input
                value={light.name}
                onChange={(event) =>
                  onChange(
                    { ...light, name: event.target.value },
                    `name-${light.id}`,
                  )
                }
              />
            </label>
            {orphanTargets && orphanTargets.length > 0 && (
              <label>
                移到開關
                <select
                  value=""
                  onChange={(event) =>
                    onChange({ ...light, switchId: event.target.value })
                  }
                >
                  <option value="">請選擇</option>
                  {orphanTargets.map(({ id, name, equipment }) => (
                    <option key={id} value={id}>
                      {equipment}｜{name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p>
              {light.kind === 'area'
                ? '按 Tab 編輯形狀：以點、線、面選取後拖曳或按 G 移動。點模式可拖曳＋新增角點，雙擊圓點刪除。'
                : '直接在圖面上拖曳或按 G 移動，拖曳箭頭沿軸向移動，或用方向鍵微調。'}
            </p>
            {light.kind === 'area' && (
              <>
                <button type="button" onClick={() => onChange(addHole(light))}>
                  ＋ 挖空
                </button>
                {light.holes?.map((_, hole) => (
                  <button
                    key={hole}
                    type="button"
                    onClick={() => onChange(removeHole(light, hole))}
                  >
                    取消挖空 {hole + 1}
                  </button>
                ))}
                {light.holes && light.holes.length > 0 && (
                  <p>面模式可移動整個空洞，點、線模式調整形狀。</p>
                )}
              </>
            )}
            <button type="button" onClick={() => onRemove(light.id)}>
              刪除 {light.id}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
