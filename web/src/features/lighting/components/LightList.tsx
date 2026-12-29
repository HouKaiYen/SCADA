import type { Light } from '../model/lighting';

/** 燈具清單；選取的設定在清單外，清單各列高度不變。 */
export function LightList({
  lights,
  selectedIds,
  onSelect,
}: {
  lights: readonly Light[];
  selectedIds: readonly string[];
  /** adding：按住 Shift 或 Ctrl，加入或移除而不是改選 */
  onSelect: (id: string, adding: boolean) => void;
}) {
  return (
    <ul className="light-editor__list">
      {lights.map((light) => (
        <li key={light.id} data-light-id={light.id}>
          <button
            type="button"
            aria-pressed={selectedIds.includes(light.id)}
            onClick={(event) =>
              onSelect(light.id, event.shiftKey || event.ctrlKey)
            }
          >
            <span>
              {light.id} {light.name}
            </span>
            <small>{light.kind === 'area' ? '區域' : '點燈'}</small>
          </button>
        </li>
      ))}
    </ul>
  );
}
