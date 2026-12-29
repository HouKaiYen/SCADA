import {
  isInside,
  lightTouches,
  ringTouches,
  segmentTouches,
  type Box,
} from './box-touch';
import type { EditMode, EditorMode } from './edit-mode';
import {
  edgeKeys,
  nextLightId,
  removeVertices,
  ringKeys,
  ringsOf,
  type AreaLight,
  type Light,
  type VertexKey,
} from './lighting';

/** 選取的燈具；keys 為編輯模式選取的角點，物件模式沒有 keys。 */
export type LightPick = {
  readonly id: string;
  readonly keys?: readonly VertexKey[];
};
export type Picks = readonly LightPick[];
/** 取代、加入或移出原本的選取。 */
export type SelectHow = 'set' | 'add' | 'subtract';

const unique = (keys: readonly VertexKey[]) => [...new Set(keys)];

/** 以 changed 取代同編號的燈具。 */
export const replaceLights = (
  lights: readonly Light[],
  changed: readonly Light[],
) => lights.map((light) => changed.find(({ id }) => id === light.id) ?? light);

const allKeys = (light: AreaLight): VertexKey[] =>
  ringsOf(light).flatMap((_, ring) => ringKeys(light, ring));

/** 可單獨選取的元素，以角點表示；外框的面連同挖空一起選取。 */
function elementsOf(light: AreaLight, mode: EditMode): VertexKey[][] {
  if (mode === 'vertex') return allKeys(light).map((key) => [key]);
  if (mode === 'edge')
    return ringsOf(light).flatMap((points, ring) =>
      points.map((_, index) => edgeKeys(light, ring, index)),
    );
  return ringsOf(light).map((_, ring) =>
    ring === 0 ? allKeys(light) : ringKeys(light, ring),
  );
}

/** 對每個區域取得角點，沒有角點的區域不列入。 */
const pickEach = (
  lights: readonly Light[],
  keysOf: (light: AreaLight) => readonly VertexKey[],
): Picks =>
  lights.flatMap((light) => {
    const keys = light.kind === 'area' ? unique(keysOf(light)) : [];
    return keys.length ? [{ id: light.id, keys }] : [];
  });

const keysIn = (picks: Picks, id: string) =>
  picks.find((pick) => pick.id === id)?.keys ?? [];

/** 切換點、線、面時只保留完整選取的元素。 */
export const snapPicks = (
  lights: readonly Light[],
  picks: Picks,
  mode: EditMode,
) =>
  pickEach(lights, (light) => {
    const keys = keysIn(picks, light.id);
    return elementsOf(light, mode)
      .filter((element) => element.every((key) => keys.includes(key)))
      .flat();
  });

export const pickAll = (lights: readonly Light[], mode: EditorMode): Picks =>
  mode === 'object'
    ? lights.map(({ id }) => ({ id }))
    : pickEach(lights, allKeys);

/** 反向選取。 */
export const invertPicks = (
  lights: readonly Light[],
  picks: Picks,
  mode: EditorMode,
): Picks =>
  mode === 'object'
    ? lights
        .filter((light) => !picks.some(({ id }) => id === light.id))
        .map(({ id }) => ({ id }))
    : pickEach(lights, (light) => {
        const keys = keysIn(picks, light.id);
        return elementsOf(light, mode)
          .filter((element) => !element.every((key) => keys.includes(key)))
          .flat();
      });

/** 框選：物件模式碰到就選取；線模式優先取整條在框內的線，都沒有時取碰到的線。 */
export function picksInBox(
  lights: readonly Light[],
  box: Box,
  mode: EditorMode,
): Picks {
  if (mode === 'object')
    return lights
      .filter((light) => lightTouches(light, box))
      .map(({ id }) => ({ id }));
  if (mode === 'face')
    return pickEach(lights, (light) =>
      ringsOf(light).flatMap((ring, order) => {
        const touched =
          order === 0 ? lightTouches(light, box) : ringTouches(ring, box);
        return touched ? elementsOf(light, mode)[order] : [];
      }),
    );
  const matching = (test: (points: AreaLight['points']) => boolean) =>
    pickEach(lights, (light) =>
      elementsOf(light, mode)
        .filter((element) =>
          test(
            element.map((key) => {
              const [ring, index] = key.split(':').map(Number);
              return ringsOf(light)[ring][index];
            }),
          ),
        )
        .flat(),
    );
  const inside = matching((points) =>
    points.every((point) => isInside(point, box)),
  );
  return inside.length || mode === 'vertex'
    ? inside
    : matching(([from, to]) => segmentTouches(from, to, box));
}

export function combinePicks(
  current: Picks,
  next: Picks,
  how: SelectHow,
): Picks {
  if (how === 'set') return next;
  if (how === 'add')
    return [
      ...current.map(({ id, keys }) =>
        keys ? { id, keys: unique([...keys, ...keysIn(next, id)]) } : { id },
      ),
      ...next.filter(({ id }) => !current.some((pick) => pick.id === id)),
    ];
  return current.flatMap((pick) => {
    const removed = next.find(({ id }) => id === pick.id);
    if (!removed) return [pick];
    const keys = pick.keys?.filter((key) => !removed.keys?.includes(key));
    return keys?.length ? [{ id: pick.id, keys }] : [];
  });
}

/** 已完整選取時移出，否則加入。 */
export function togglePick(current: Picks, target: LightPick): Picks {
  const pick = current.find(({ id }) => id === target.id);
  const included =
    pick && (target.keys ?? []).every((key) => pick.keys?.includes(key));
  return combinePicks(current, [target], included ? 'subtract' : 'add');
}

/** 刪除選取的燈具與角點；每個輪廓至少保留三點，沒有變更時回傳原本的內容。 */
export function removePicks(
  lights: readonly Light[],
  picks: Picks,
): readonly Light[] {
  const next = lights.flatMap((light) => {
    const pick = picks.find(({ id }) => id === light.id);
    if (!pick) return [light];
    const { keys } = pick;
    // 整個區域的角點都選取時刪除整個區域
    if (
      light.kind !== 'area' ||
      !keys ||
      allKeys(light).every((key) => keys.includes(key))
    )
      return [];
    const kept = removeVertices(light, keys);
    const same =
      allKeys(kept).length === allKeys(light).length &&
      ringsOf(kept).length === ringsOf(light).length;
    return [same ? light : kept];
  });
  const same =
    next.length === lights.length &&
    next.every((light, index) => light === lights[index]);
  return same ? lights : next;
}

/** 複製選取的燈具，屬於相同的開關。 */
export function copyLights(lights: readonly Light[], picks: Picks): Light[] {
  const copies: Light[] = [];
  for (const light of lights)
    if (picks.some(({ id }) => id === light.id))
      copies.push({ ...light, id: nextLightId([...lights, ...copies]) });
  return copies;
}
