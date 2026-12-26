import { applyAlarmDefaults } from '@/features/equipment/model/alarm-defaults';
import {
  addressRef,
  objectTypeOf,
  type Address,
} from '@/features/communication';
import { confirmAction } from '@/shared/ui';
import { PointAlarmFields } from './PointAlarmFields';
import { hasHistory } from '@/features/equipment/model/history-sampling';
import { isRecordable } from '@/features/equipment/model/point-recording';
import { PointHistoryFields } from './PointHistoryFields';
import { PointRecordingFields } from './PointRecordingFields';
import {
  pointProblem,
  rangeLabel,
  removeConfirmText,
  removePoint,
  type Decoding,
  type EquipmentData,
  type Point,
} from '@/features/equipment/model/equipment';
import { siteInfo } from '@/features/equipment/model/point-shared';
import {
  problemsOfPoint,
  problemText,
  useSyncStatus,
} from '@/features/equipment/api/use-sync-status';
import { FieldFault } from '../FieldFault';
import type { PointLinks } from '@/features/equipment/model/point-links';
import { decodeFields } from './decode-fields';
import { pointNameProblem } from '@/features/equipment/model/point-name';
import { PointAccessFields } from './PointAccessFields';
import { PointControlFields } from './PointControlFields';
import { PointDecodeFields } from './PointDecodeFields';
import { PointIconField } from './PointIconField';
import { PointInvertField } from './PointInvertField';
import '../equipment.css';

/** 已在欄位旁顯示原因的伺服器欄位，其餘原因列在點位設定頂端。 */
const markedFields = [
  'addressId',
  'writable',
  'feedbackPointId',
  'alarm',
  ...decodeFields,
];

/** 點位設定：設備、名稱、角色、解碼、狀態文字或單位、警報。 */
export function PointEditor({
  point,
  address,
  data,
  onChange,
  onRemoved,
  onChangeAddress,
  links,
}: {
  point: Point;
  address: Address;
  data: EquipmentData;
  onChange: (next: EquipmentData) => void;
  onRemoved: () => void;
  onChangeAddress?: () => void;
  links: PointLinks;
}) {
  const site = siteInfo();
  const moduleName =
    data.modules.find((item) => item.id === address.moduleId)?.name ?? '';
  const decode = point.decode;
  const objectType = objectTypeOf(address.area);
  const problem = pointProblem(point, data);
  const rejected = problemsOfPoint(useSyncStatus().problems, point.id);
  // 名稱沒填或太長已標在輸入框上；伺服器對此只回籠統訊息，不再重複列在頂端
  const nameProblem = pointNameProblem(point.pointName);

  function patch(values: Partial<Point>) {
    commit(applyAlarmDefaults(point, { ...point, ...values }, place));
  }
  function commit(next: Point) {
    onChange({
      ...data,
      points: data.points.map((item) => (item.id === point.id ? next : item)),
    });
  }
  function place(equipmentId: string) {
    const equipment = data.equipment.find((item) => item.id === equipmentId);
    return {
      floor: site.pageName(equipment?.pageId ?? ''),
      subsystemId: equipment?.subsystemId ?? '',
      equipmentName: equipment?.name ?? '',
    };
  }

  const patchDecode = (values: Partial<Decoding>) =>
    patch({ decode: { ...decode, ...values } as Decoding });

  return (
    <div className="point-editor">
      {problem && <p className="field-error">⚠ {problem}</p>}
      {rejected
        .filter(
          (item) =>
            !markedFields.includes(item.field ?? '') &&
            !(nameProblem && item.field === undefined),
        )
        .map((item) => (
          <p
            key={`${item.field ?? ''}|${item.message}`}
            className="field-error"
            role="alert"
          >
            ⚠ 伺服器不接受：{problemText(item)}
          </p>
        ))}

      <FieldFault problems={rejected} field="addressId">
        <div className="point-address">
          <span>
            {objectType ? 'BACnet 物件：' : '通訊位址：'}
            <strong>
              {moduleName}｜{rangeLabel(point, data)}
            </strong>
          </span>
          {onChangeAddress && (
            <button type="button" onClick={onChangeAddress}>
              {objectType ? '更換物件' : '更換位址'}
            </button>
          )}
        </div>
      </FieldFault>

      <label>
        設備
        <select
          value={point.equipmentId}
          onChange={(event) => patch({ equipmentId: event.target.value })}
        >
          {data.equipment.map((item) => (
            <option key={item.id} value={item.id}>
              {site.label(item)}
            </option>
          ))}
        </select>
      </label>

      <PointIconField point={point} onPatch={patch} />
      <PointAccessFields
        point={point}
        address={address}
        rejected={rejected}
        links={links}
        onPatch={patch}
      />
      <PointControlFields
        point={point}
        data={data}
        rejected={rejected}
        onPatch={patch}
      />

      {/* 訊號反向直接作用在原始訊號上，先反向才進行解碼、顯示與警報判斷，所以排在解碼設定之前 */}
      <PointInvertField point={point} onPatchDecode={patchDecode} />
      <PointDecodeFields
        point={point}
        address={address}
        data={data}
        rejected={rejected}
        patch={patch}
        patchDecode={patchDecode}
        onCommit={commit}
      />

      <FieldFault problems={rejected} field="alarm">
        <PointAlarmFields
          links={links}
          point={point}
          data={data}
          onChange={onChange}
        />
      </FieldFault>

      {isRecordable(data, point) && (
        <PointRecordingFields
          key={`recording-${point.id}`}
          point={point}
          data={data}
          onChange={onChange}
        />
      )}
      {hasHistory(data, point) && (
        <PointHistoryFields
          key={point.id}
          point={point}
          data={data}
          onChange={onChange}
        />
      )}

      <button
        type="button"
        onClick={async () => {
          if (
            !(await confirmAction({
              action: '移除',
              message: removeConfirmText(data, point),
              danger: true,
            }))
          )
            return;
          onChange(removePoint(data, point.id));
          onRemoved();
        }}
      >
        移除此點位（{addressRef(address)}）
      </button>
    </div>
  );
}
