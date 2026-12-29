import type { DeviceImportForm } from '../hooks/use-device-import';

/** 送出前的結果：問題清單，或將建立的內容與每輪讀取次數。 */
export function ImportPreview({ form }: { form: DeviceImportForm }) {
  const { file, bacnet, plan, problems, requests, rejected } = form;
  return (
    <>
      {(problems.length > 0 && file) || rejected.length > 0 ? (
        <ul className="import-problems">
          {[...problems, ...rejected].map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        plan &&
        requests && (
          <p className="import-summary">
            將建立：
            {plan.connection?.kind === 'new' && `連線 ${plan.row.host}、`}
            {plan.module.kind === 'new'
              ? bacnet
                ? `BACnet 設備 ${plan.row.host}、`
                : `模組 Unit ${plan.row.unitId}、`
              : `（沿用既有${bacnet ? ' BACnet 設備' : '模組'}）`}
            {plan.equipment.length} 台設備（{plan.equipment[0]?.name}
            {plan.equipment.length > 1 && ` … ${plan.equipment.at(-1)?.name}`}
            ）、
            {plan.equipment.reduce(
              (sum, item) => sum + item.points.length,
              0,
            )}{' '}
            個點位。每輪讀取
            {bacnet
              ? ` ${requests.single} 個物件`
              : ` ${requests.batch} 次（逐點 ${requests.single}）`}
            。
          </p>
        )
      )}
    </>
  );
}
