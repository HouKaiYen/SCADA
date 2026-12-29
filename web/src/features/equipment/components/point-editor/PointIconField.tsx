import { comboStatesForIcon } from '@/features/equipment/model/bit-combo';
import { isNumeric } from '@/features/equipment/model/point-decoding';
import { type Point } from '@/features/equipment/model/equipment';
import {
  defaultPointIcon,
  textsForIcon,
} from '@/features/equipment/model/icons';
import { IconPicker } from '../IconPicker';
import { withStates } from '@/features/equipment/model/with-states';

/** 唯讀的狀態點位可選圖示；其他點位說明卡片上的呈現方式。 */
export function PointIconField({
  point,
  onPatch,
}: {
  point: Point;
  onPatch: (values: Partial<Point>) => void;
}) {
  const decode = point.decode;
  const binary = decode.kind === 'bit' || decode.kind === 'registerBit';
  const numeric = isNumeric(decode);
  return (
    <>
      {numeric && !point.writable ? (
        <p className="hint">數值點位在圖控卡片上只顯示名稱、數值與單位。</p>
      ) : point.writable ? (
        <p className="hint">
          {decode.kind === 'codeMap'
            ? '可控制的代碼對照在圖控卡片上顯示為開關（2 個代碼，第一個為關）或選單（3 個以上）。'
            : '可控制的點位在圖控卡片上顯示為開關或設定值控制。'}
        </p>
      ) : (
        <IconPicker
          label="點位圖示"
          value={point.icon}
          fallback={defaultPointIcon(point.decode.kind)}
          onChange={(icon) =>
            onPatch({
              icon,
              // 數位點位帶入圖示對應的顯示文字（自訂過的不變）
              ...(binary
                ? textsForIcon(icon, point.icon, point.offText, point.onText)
                : {}),
              // 雙位元組合帶入圖示對應的組合狀態（例如 ATS）
              ...(decode.kind === 'bitCombo' &&
              comboStatesForIcon(icon, point.icon, decode.states)
                ? {
                    decode: withStates(
                      decode,
                      comboStatesForIcon(icon, point.icon, decode.states) ?? [],
                    ),
                  }
                : {}),
            })
          }
        />
      )}
    </>
  );
}
