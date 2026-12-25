import { Link } from 'react-router';
import { useState, type PointerEvent } from 'react';
import { ConflictError, ForbiddenError } from '@/shared/api';
import type { FloorPlanImage } from '@/shared/floor-plan';
import { liveReadings, loadEquipmentData } from '@/features/equipment';
import type { SitePage } from '@/features/site';
import {
  addHole,
  defaultLights,
  groupLights,
  lightingSwitches,
  newLight,
  planSize,
  removeHole,
  scaleLights,
  type Light,
  type LightingSwitch,
} from '../model/lighting';
import { loadLights, saveLights } from '../api/lighting-store';
import { LightEditorPlan } from './LightEditorPlan';
import './lighting.css';

/** 燈具清單；選取的燈具展開名稱與刪除。 */
function LightList({
  lights,
  selectedId,
  orphanTargets,
  onSelect,
  onChange,
  onRemove,
}: {
  lights: readonly Light[];
  selectedId?: string;
  /** 原開關已移除的燈具可改放到這些開關底下 */
  orphanTargets?: readonly LightingSwitch[];
  onSelect: (id: string) => void;
  onChange: (light: Light) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <ul className="light-editor__list">
      {lights.map((light) => {
        const kind = light.kind === 'area' ? '區域' : '點燈';
        if (light.id !== selectedId)
          return (
            <li key={light.id} data-light-id={light.id}>
              <button type="button" onClick={() => onSelect(light.id)}>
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
                  onChange({ ...light, name: event.target.value })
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
                ? '以點、線、面模式選取後拖曳，或拖曳紅、綠箭頭沿軸向移動。點模式可拖曳＋新增角點，雙擊圓點刪除。'
                : '直接在圖面上拖曳，拖曳箭頭沿軸向移動，或用方向鍵微調。'}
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

type Hovered = { lightId?: string; switchId?: string };

/** 滑鼠所在的燈具列；不在燈具列上時為所在的開關。 */
function hoveredTarget({ target }: PointerEvent): Hovered {
  if (!(target instanceof Element)) return {};
  const lightId =
    target.closest<HTMLElement>('[data-light-id]')?.dataset.lightId;
  if (lightId) return { lightId };
  return {
    switchId: target.closest<HTMLElement>('[data-switch-id]')?.dataset.switchId,
  };
}

/** 工程區照明：在每個開關底下建立它控制的多個區域與點燈。 */
export function LightingEditor({
  floor,
  image,
  dirty,
  onDirtyChange,
}: {
  floor: SitePage;
  image: FloorPlanImage;
  dirty: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const pageId = floor.id;
  const [switches] = useState(() =>
    lightingSwitches(loadEquipmentData(), pageId, liveReadings),
  );
  const placedDefaults = () =>
    scaleLights(defaultLights(switches), planSize, image);
  const [lights, setLights] = useState(
    () => loadLights(pageId, image) ?? placedDefaults(),
  );
  const [selectedId, setSelectedId] = useState<string>();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [hovered, setHovered] = useState<Hovered>({});
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const { groups, orphans } = groupLights(switches, lights);
  const activeSwitchId = lights.find(({ id }) => id === selectedId)?.switchId;

  /** 選取燈具時展開所屬開關，確保看得到設定。 */
  function select(id: string | undefined) {
    setSelectedId(id);
    const owner = lights.find((light) => light.id === id)?.switchId;
    if (owner === undefined || !collapsed.has(owner)) return;
    const next = new Set(collapsed);
    next.delete(owner);
    setCollapsed(next);
  }

  function toggleSwitch(id: string) {
    const next = new Set(collapsed);
    if (!next.delete(id)) {
      next.add(id);
      if (id === activeSwitchId) setSelectedId(undefined);
    }
    setCollapsed(next);
  }

  const allCollapsed = switches.every(({ id }) => collapsed.has(id));
  function toggleAll() {
    setCollapsed(new Set(allCollapsed ? [] : switches.map(({ id }) => id)));
    if (!allCollapsed) setSelectedId(undefined);
  }

  function update(change: (current: Light[]) => Light[]) {
    setLights(change);
    setSaved(false);
    onDirtyChange(true);
  }
  const replace = (next: Light) =>
    update((current) =>
      current.map((light) => (light.id === next.id ? next : light)),
    );
  function add(kind: Light['kind'], switchId: string) {
    const light = newLight(kind, switchId, lights, image);
    update((current) => [...current, light]);
    setSelectedId(light.id);
  }
  const listProps = {
    selectedId,
    onSelect: setSelectedId,
    onChange: replace,
    onRemove: (removed: string) => {
      update((current) => current.filter(({ id }) => id !== removed));
      setSelectedId(undefined);
    },
  };

  return (
    <div className="light-editor">
      <div className="panel light-editor__plan">
        <LightEditorPlan
          pageName={floor.name}
          image={image}
          lights={lights}
          selectedId={selectedId}
          activeSwitchId={activeSwitchId}
          isHighlighted={({ id, switchId }) =>
            id === hovered.lightId || switchId === hovered.switchId
          }
          onSelect={select}
          onChange={replace}
        />
      </div>
      <form
        className="panel light-editor__side"
        onPointerOver={(event) => setHovered(hoveredTarget(event))}
        onPointerLeave={() => setHovered({})}
        onSubmit={(event) => {
          event.preventDefault();
          void saveLights(pageId, lights, image).then(
            () => {
              onDirtyChange(false);
              setSaved(true);
              setSaveError(undefined);
            },
            (error: unknown) => setSaveError(saveFailure(error)),
          );
        }}
      >
        <h2>照明編輯</h2>
        {switches.length === 0 ? (
          <p>
            本頁尚無照明開關。請先到
            <Link to="/engineering?step=points">設備與點位</Link>
            新增照明設備與可控制的開關點位。
          </p>
        ) : (
          <p>在開關底下新增它控制的區域與點燈，可加入多個。</p>
        )}
        {switches.length > 1 && (
          <button type="button" onClick={toggleAll}>
            {allCollapsed ? '全部展開' : '全部收合'}
          </button>
        )}
        {groups.map(({ control, lights: own }) => (
          <section
            key={control.id}
            className="light-switch"
            data-switch-id={control.id}
            data-active={control.id === activeSwitchId}
            aria-label={`${control.equipment} ${control.name}`}
          >
            <h3>
              <button
                type="button"
                className="light-switch__toggle"
                aria-expanded={!collapsed.has(control.id)}
                onClick={() => toggleSwitch(control.id)}
              >
                <span>
                  {control.name}
                  <small>
                    {control.equipment} · 控制 {own.length} 個
                  </small>
                </span>
              </button>
            </h3>
            {!collapsed.has(control.id) && (
              <>
                <LightList lights={own} {...listProps} />
                <div className="light-switch__add">
                  <button type="button" onClick={() => add('area', control.id)}>
                    ＋ 區域
                  </button>
                  <button
                    type="button"
                    onClick={() => add('point', control.id)}
                  >
                    ＋ 點燈
                  </button>
                </div>
              </>
            )}
          </section>
        ))}
        {orphans.length > 0 && (
          <section className="light-switch" aria-label="開關已移除">
            <h3>
              開關已移除
              <small>原本的開關已不在「設備與點位」，監控區不會亮起。</small>
            </h3>
            <LightList
              lights={orphans}
              orphanTargets={switches}
              {...listProps}
            />
          </section>
        )}
        {switches.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (!window.confirm('要恢復本頁的預設燈具嗎？儲存後才會生效。'))
                return;
              update(placedDefaults);
              setSelectedId(undefined);
            }}
          >
            恢復本頁預設
          </button>
        )}
        <button className="primary" disabled={!dirty}>
          儲存圖控
        </button>
        <output aria-live="polite">
          {dirty
            ? '有未儲存的變更。'
            : saved
              ? '已儲存，監控圖控重新載入後更新。'
              : ''}
        </output>
        {saveError && <p role="alert">{saveError}</p>}
      </form>
    </div>
  );
}

/** 儲存失敗的說明；被他人更新時要重新整理頁面讀取最新內容。 */
function saveFailure(error: unknown) {
  if (error instanceof ConflictError && error.code === 'lockedByOther')
    return error.message;
  if (error instanceof ConflictError)
    return '這個頁面已被其他人更新，請重新整理頁面讀取後再修改。';
  if (error instanceof ForbiddenError) return '沒有儲存圖控的權限。';
  return '儲存失敗，請稍後再試。';
}
