import {
  addHole,
  removeHole,
  type Light,
  type LightingSwitch,
} from '../model/lighting';

/** 目前選取的燈具設定；放在清單之外，選取時清單與圖面不移動。 */
export function LightSettings({
  selection,
  orphanTargets,
  onChange,
  onRemove,
}: {
  selection: readonly Light[];
  /** 選取的燈具原開關已移除時，可改放到這些開關底下 */
  orphanTargets?: readonly LightingSwitch[];
  /** step 相同的連續變更算同一步 */
  onChange: (light: Light, step?: string) => void;
  onRemove: (ids: readonly string[]) => void;
}) {
  if (selection.length === 0)
    return (
      <div className="light-selection">
        <p>選取圖面或清單上的燈具後，在這裡改名稱、挖空或刪除。</p>
      </div>
    );
  if (selection.length > 1) {
    const switches = new Set(selection.map(({ switchId }) => switchId));
    return (
      <div className="light-selection" role="status">
        <strong>
          已選取 {selection.length} 個燈具，分屬 {switches.size} 個開關
        </strong>
        <p>可在圖面上一起拖曳、按 G 或用方向鍵移動。</p>
        <button
          type="button"
          onClick={() => onRemove(selection.map(({ id }) => id))}
        >
          刪除 {selection.length} 個燈具
        </button>
      </div>
    );
  }
  const [light] = selection;
  return (
    <div className="light-selection" data-light-id={light.id}>
      <label>
        {light.id} {light.kind === 'area' ? '區域' : '點燈'}名稱
        <input
          value={light.name}
          onChange={(event) =>
            onChange({ ...light, name: event.target.value }, `name-${light.id}`)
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
      <div className="light-selection__actions">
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
          </>
        )}
        <button type="button" onClick={() => onRemove([light.id])}>
          刪除 {light.id}
        </button>
      </div>
    </div>
  );
}
