import {
  pairCandidates,
  pairCodeLabel,
} from '@/features/equipment/model/bit-pair';
import { addressRef } from '@/features/communication';
import {
  type EquipmentData,
  type Point,
  type PairState,
} from '@/features/equipment/model/equipment';

type PairDecode = Extract<Point['decode'], { kind: 'bitPair' }>;

/** 雙位元組合的解碼設定：第二個位元位址與四種組合的顯示文字。 */
export function PairDecodeFields({
  point,
  decode,
  data,
  onChange,
}: {
  point: Point;
  decode: PairDecode;
  data: EquipmentData;
  onChange: (decode: PairDecode) => void;
}) {
  const start = data.addresses.find((item) => item.id === point.addressId);
  const candidates = pairCandidates(point, data);
  const patchState = (code: string, values: Partial<PairState>) =>
    onChange({
      ...decode,
      states: decode.states.map((item) =>
        item.code === code ? { ...item, ...values } : item,
      ),
    });

  return (
    <>
      <div className="field-pair">
        <label>
          位元 1
          <input value={start ? addressRef(start) : ''} readOnly />
        </label>
        <label>
          位元 2
          <select
            value={decode.secondAddressId}
            onChange={(event) =>
              onChange({ ...decode, secondAddressId: event.target.value })
            }
          >
            <option value="">（請選擇）</option>
            {candidates.map((item) => (
              <option key={item.id} value={item.id}>
                {addressRef(item)}
                {item.note ? `｜${item.note}` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="pair-states">
        {decode.states.map((row) => (
          <label key={row.code} className="pair-state">
            <span>
              <code>{row.code}</code>
              <small>{pairCodeLabel(row.code)}</small>
            </span>
            <input
              aria-label={`組合 ${row.code} 顯示文字`}
              value={row.text}
              onChange={(event) =>
                patchState(row.code, { text: event.target.value })
              }
            />
          </label>
        ))}
      </div>
      <p className="hint">
        兩個位元合成一個點位，例如 ATS 的台電側（位元 1）與發電機側（位元
        2）到位回授；選 ATS 圖示會帶入對應狀態。
      </p>
    </>
  );
}
