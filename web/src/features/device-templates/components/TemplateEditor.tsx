import {
  objectTypes,
  areaNames,
  type Area,
  type ModbusArea,
} from '@/features/communication';
import {
  pointWords,
  readRequests,
  templateAddresses,
  templateProblems,
  type DeviceTemplate,
  type TemplatePoint,
} from '../model/device-template';
import { energySubsystem, meterItems } from '@/features/equipment';
import { TemplateHeadFields } from './TemplateHeadFields';
import { TemplatePointTable } from './TemplatePointTable';

const modbusAreas = Object.keys(areaNames) as ModbusArea[];

/** 移除一點；實際值以順序指定，後面的點位往前移。 */
const withoutPoint = (points: readonly TemplatePoint[], index: number) =>
  points
    .filter((_, at) => at !== index)
    .map((point) => {
      const feedback = point.settings?.feedback;
      if (!point.settings || feedback === undefined || feedback < index)
        return point;
      return {
        ...point,
        settings: {
          ...point.settings,
          feedback: feedback === index ? undefined : feedback - 1,
        },
      };
    });

/** 編輯設備設定檔：基本設定、讀取區塊與點位表；問題全部列在下方。 */
export function TemplateEditor({
  value: draft,
  onChange,
}: {
  value: DeviceTemplate;
  onChange: (next: DeviceTemplate) => void;
}) {
  const problems = templateProblems(draft);
  const modbus = draft.protocol === 'modbus';
  const areas: readonly Area[] = modbus
    ? modbusAreas
    : objectTypes.map((item) => item.area);
  const meterOptions =
    draft.subsystemId === energySubsystem
      ? meterItems[draft.meterKind ?? 'electric']
      : undefined;
  const requests =
    problems.length === 0
      ? readRequests(templateAddresses(draft), draft)
      : undefined;

  const set = (patch: Partial<DeviceTemplate>) =>
    onChange({ ...draft, ...patch });
  const setPoint = (index: number, patch: Partial<TemplatePoint>) =>
    set({
      points: draft.points.map((item, at) =>
        at === index ? { ...item, ...patch } : item,
      ),
    });

  function addPoint() {
    const last = draft.points.at(-1);
    const area = last?.area ?? areas[0];
    set({
      points: [
        ...draft.points,
        {
          name: '',
          area,
          offset: last ? last.offset + pointWords(last) : modbus ? 0 : 1,
          format: last?.format,
          // 同一台設備的字組與位元組順序通常相同
          lowWordFirst: last?.lowWordFirst,
          swapBytes: last?.swapBytes,
          decimals: last?.decimals,
          unit: '',
        },
      ],
    });
  }

  return (
    <div className="template-editor">
      <TemplateHeadFields value={draft} onPatch={set} />
      <p className="hint">
        位址填第 1 迴路的
        {modbus ? '協定位址（自 0 起）' : '物件編號'}，第 n
        迴路＝位址＋(n−1)×間距。
        {modbus &&
          '設備讀取大量位址會回例外碼時，調小區塊大小；跨越設備不存在的位址不會合併讀取。'}
      </p>
      {modbus && (
        <p className="hint">
          小數位用來換算：設備傳 2205、小數位 1，得到 220.5。float
          型別傳來的已是實際值，填 0。
        </p>
      )}

      {draft.points.some((point) => point.settings) && (
        <p className="hint">
          點位下方的其他設定來自原設備；要修改時在 ③ 改好設備，再存一次設定檔。
        </p>
      )}

      <TemplatePointTable
        value={draft}
        areas={areas}
        meterOptions={meterOptions}
        onPatchPoint={setPoint}
        onRemovePoint={(index) =>
          set({ points: withoutPoint(draft.points, index) })
        }
      />
      <button type="button" onClick={addPoint}>
        ＋ 點位
      </button>

      {problems.length > 0 ? (
        <ul className="import-problems" aria-label="設定檔問題">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : (
        requests && (
          <p className="hint">
            {draft.loops} 個迴路全部啟用時，每輪讀取
            {modbus
              ? ` ${requests.batch} 次（逐點讀取為 ${requests.single} 次）`
              : ` ${requests.single} 個物件`}
            。
          </p>
        )
      )}
    </div>
  );
}
