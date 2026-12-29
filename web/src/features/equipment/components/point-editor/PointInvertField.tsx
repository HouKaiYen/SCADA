import type { Decoding, Point } from '@/features/equipment/model/equipment';

/** 數位點位的訊號反向。 */
export function PointInvertField({
  point,
  onPatchDecode,
}: {
  point: Point;
  onPatchDecode: (values: Partial<Decoding>) => void;
}) {
  const decode = point.decode;
  const binary = decode.kind === 'bit' || decode.kind === 'registerBit';
  return (
    <>
      {binary && (
        <div className="invert-field">
          <label className="check-row invert-row">
            <input
              type="checkbox"
              checked={
                (decode.kind === 'bit' || decode.kind === 'registerBit') &&
                decode.invert === true
              }
              onChange={(event) =>
                onPatchDecode({ invert: event.target.checked || undefined })
              }
            />
            訊號反向（常閉接點）
          </label>
          <p className="hint invert-hint">
            {(decode.kind === 'bit' || decode.kind === 'registerBit') &&
            decode.invert
              ? `原始值 0 顯示「${point.onText || '1'}」、1 顯示「${point.offText || '0'}」${point.writable ? '；控制時寫入相反的值' : ''}。`
              : '對原始訊號直接反向（0、1 互換），之後才解碼、顯示與判斷警報；適用於常閉接點或反向輸出。'}
          </p>
        </div>
      )}
    </>
  );
}
