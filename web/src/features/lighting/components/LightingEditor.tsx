import { Link } from 'react-router';
import { useRef, useState, type PointerEvent } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import { liveReadings, loadEquipmentData } from '@/features/equipment';
import type { SitePage } from '@/features/site';
import { saveFailure } from '@/features/graphics';
import { useHistory } from '@/shared/lib';
import { confirmAction, PageSave } from '@/shared/ui';
import {
  defaultLights,
  newLight,
  planSize,
  scaleLights,
  type Light,
} from '../model/lighting';
import { groupLights, lightingSwitches } from '../model/lighting-controls';
import { replaceLights } from '../model/light-selection';
import { loadLights, saveLights } from '../api/lighting-store';
import { LightEditorPlan } from './LightEditorPlan';
import { LightList } from './LightList';
import { LightSettings } from './LightSettings';
import './lighting.css';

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
  const [lights, setLights] = useState<readonly Light[]>(
    () => loadLights(pageId, image) ?? placedDefaults(),
  );
  const [savedLights, setSavedLights] = useState(lights);
  // 儲存完成時用來判斷途中有沒有再修改
  const latestLights = useRef(lights);
  const [pickedIds, setPickedIds] = useState<readonly string[]>([]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [hovered, setHovered] = useState<Hovered>({});
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const { groups, orphans } = groupLights(switches, lights);
  // 復原後可能已沒有原本選取的燈具
  const selection = lights.filter(({ id }) => pickedIds.includes(id));
  const selectedIds = selection.map(({ id }) => id);
  const activeSwitchId =
    selection.length === 1 ? selection[0].switchId : undefined;

  /** 只選一個燈具時展開所屬開關，確保看得到設定。 */
  function select(ids: readonly string[]) {
    setPickedIds(ids);
    const owner =
      ids.length === 1
        ? lights.find((light) => light.id === ids[0])?.switchId
        : undefined;
    if (owner === undefined || !collapsed.has(owner)) return;
    const next = new Set(collapsed);
    next.delete(owner);
    setCollapsed(next);
  }

  function toggleSwitch(id: string) {
    const next = new Set(collapsed);
    if (!next.delete(id)) {
      next.add(id);
      setPickedIds(
        selection
          .filter(({ switchId }) => switchId !== id)
          .map((light) => light.id),
      );
    }
    setCollapsed(next);
  }

  const allCollapsed = switches.every(({ id }) => collapsed.has(id));
  function toggleAll() {
    setCollapsed(new Set(allCollapsed ? [] : switches.map(({ id }) => id)));
    if (!allCollapsed) setPickedIds([]);
  }

  function show(next: readonly Light[]) {
    latestLights.current = next;
    setLights(next);
    setSaved(false);
    onDirtyChange(next !== savedLights);
  }
  const { commit, record } = useHistory({ value: lights, onChange: show });
  function add(kind: Light['kind'], switchId: string) {
    const light = newLight(kind, switchId, lights, image);
    commit([...lights, light]);
    setPickedIds([light.id]);
  }
  function remove(ids: readonly string[]) {
    commit(lights.filter(({ id }) => !ids.includes(id)));
    setPickedIds([]);
  }
  const listProps = {
    selectedIds,
    onSelect: (id: string, adding: boolean) => {
      if (!adding) setPickedIds([id]);
      else if (selectedIds.includes(id))
        setPickedIds(selectedIds.filter((other) => other !== id));
      else setPickedIds([...selectedIds, id]);
    },
  };

  return (
    <div className="light-editor">
      <div className="panel light-editor__plan">
        <LightEditorPlan
          pageName={floor.name}
          image={image}
          lights={lights}
          selectedIds={selectedIds}
          activeSwitchId={activeSwitchId}
          isHighlighted={({ id, switchId }) =>
            id === hovered.lightId || switchId === hovered.switchId
          }
          onSelect={select}
          onPreview={show}
          onMoved={record}
          onChange={commit}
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
              const unchanged = latestLights.current === lights;
              onDirtyChange(!unchanged);
              setSavedLights(lights);
              setSaved(unchanged);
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
        <div className="light-editor__groups">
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
                    <button
                      type="button"
                      onClick={() => add('area', control.id)}
                    >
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
              <LightList lights={orphans} {...listProps} />
            </section>
          )}
        </div>
        <LightSettings
          selection={selection}
          orphanTargets={
            orphans.some(({ id }) => id === selectedIds[0])
              ? switches
              : undefined
          }
          onChange={(next, step) => commit(replaceLights(lights, [next]), step)}
          onRemove={remove}
        />
        <div className="light-editor__actions">
          {switches.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                if (
                  !(await confirmAction({
                    action: '恢復預設',
                    message: '要恢復本頁的預設燈具嗎？儲存後才會生效。',
                    danger: true,
                  }))
                )
                  return;
                commit(placedDefaults());
                setPickedIds([]);
              }}
            >
              恢復本頁預設
            </button>
          )}
        </div>
        <PageSave
          dirty={dirty}
          status={saved ? '已儲存，監控圖控重新載入後更新。' : ''}
          error={saveError}
        />
      </form>
    </div>
  );
}
