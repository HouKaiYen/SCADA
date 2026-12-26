import type { ReactNode } from 'react';
import type { Subject } from '../model/energy-analysis';
import {
  builtInFrom,
  type RatePeriod,
  type RateVersion,
} from '../model/rate-periods';
import type { Tariff } from '../hooks/use-tariff';

export const money = (value: number) =>
  Math.round(value).toLocaleString('en-US');

export const slashDate = (day: string) => day.replaceAll('-', '/');

const rateName = ({ effectiveFrom }: RateVersion) =>
  effectiveFrom === builtInFrom
    ? '採用內建費率'
    : `採用 ${slashDate(effectiveFrom)} 起的費率`;

/** 這個方案當月採用的費率；跨生效日期時列出各分段。 */
export function RateNote({
  periods,
  now,
}: {
  periods: readonly RatePeriod[];
  now: number;
}) {
  const month = new Date(now).getMonth() + 1;
  return periods.map(({ version, firstDay, lastDay, days }) => (
    <small key={version.id} className="analysis__rate">
      {periods.length === 1
        ? rateName(version)
        : `${month}/${firstDay}～${month}/${lastDay} ${rateName(version)}（${days} 天）`}
    </small>
  ));
}

/** 有方案在當月調價時，說明分段計價的規則。 */
export function SplitRule({
  bills,
}: {
  bills: readonly { periods: readonly RatePeriod[] }[];
}) {
  if (!bills.some(({ periods }) => periods.length > 1)) return null;
  return (
    <p className="analysis__warn">
      當月費率有調整：用量依日期套用當時的費率；基本費與累進級距按各版本涵蓋的天數比例計算。
    </p>
  );
}

/** 計費表：工程區可選擇，監控區只顯示名稱。 */
export function BillingMeter({
  label,
  tariff,
  subjects,
  engineering,
}: {
  label: string;
  tariff: Tariff;
  subjects: readonly Subject[];
  engineering: boolean;
}) {
  const { settings, billing } = tariff;
  if (!engineering)
    return (
      <span>
        {label} <strong>{billing.name}</strong>
      </span>
    );
  return (
    <label className="analysis__field">
      {label}
      <select
        value={settings.billingId ?? settings.effectiveBillingId ?? ''}
        onChange={(event) => tariff.change({ billingId: event.target.value })}
      >
        {subjects.map(({ id, name, virtual }) => (
          <option key={id} value={id}>
            {name}
            {virtual ? '（虛擬）' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

/** 影響試算結果的提醒：計費表尚未儲存、部分時間沒有資料。 */
export function UsageNotes({ tariff }: { tariff: Tariff }) {
  return (
    <>
      {tariff.billingChanged && (
        <p className="analysis__warn">
          目前仍以「{tariff.billing.name}」試算，儲存後改用新選的計費表。
        </p>
      )}
      {tariff.missingHours > 0 && !tariff.empty && (
        <p className="analysis__warn">
          {tariff.past ? tariff.periodName : '本月'}有 {tariff.missingHours}{' '}
          小時沒有保存的用量，未計入試算。
        </p>
      )}
    </>
  );
}

/** 過去月份沒有用量時的說明，取代只有基本費的試算。 */
export function NoUsage({ tariff }: { tariff: Tariff }) {
  return <p className="panel">{tariff.periodName}沒有保存的用量，無法試算。</p>;
}

/** 工程區：這個方案是否在能源管理顯示。 */
export function ShownCheckbox({
  tariff,
  plan,
}: {
  tariff: Tariff;
  plan: { readonly id: string; readonly group: string; readonly name: string };
}) {
  const { shownPlanIds } = tariff.settings;
  const shown = shownPlanIds.includes(plan.id);
  return (
    <input
      type="checkbox"
      aria-label={`${plan.group}${plan.name}在能源管理顯示`}
      checked={shown}
      onChange={() =>
        tariff.change({
          shownPlanIds: shown
            ? shownPlanIds.filter((id) => id !== plan.id)
            : [...shownPlanIds, plan.id],
        })
      }
    />
  );
}

export function SaveTariff({
  label,
  tariff,
}: {
  label: string;
  tariff: Tariff;
}) {
  return (
    <div className="energy__toolbar">
      <button
        type="button"
        className="primary"
        disabled={!tariff.dirty || tariff.saving}
        onClick={() => void tariff.save()}
      >
        {label}
      </button>
      {tariff.problem && <p role="alert">{tariff.problem}</p>}
      <output aria-live="polite">
        {tariff.dirty ? '有未儲存的變更。' : tariff.notice}
      </output>
    </div>
  );
}

/** 右側上方的重點數字。 */
export function Tile({
  label,
  note,
  children,
}: {
  label: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {children}
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}

/** 方案名稱、最省標示與採用的費率。 */
export function PlanCell({
  plan,
  best,
  periods,
  now,
}: {
  plan: { readonly group: string; readonly name: string };
  best: boolean;
  periods: readonly RatePeriod[];
  now: number;
}) {
  return (
    <td>
      <small>{plan.group}</small> {plan.name}
      {best && <span className="analysis__best">最省</span>}
      <RateNote periods={periods} now={now} />
    </td>
  );
}

/** 合計金額，底下的長條依最高的方案等比例，方便上下比較。 */
export function TotalCell({ total, max }: { total: number; max: number }) {
  return (
    <td className="analysis__total">
      <strong>{money(total)}</strong>
      <span
        className="analysis__bar"
        style={{ width: `${max > 0 ? (total / max) * 100 : 0}%` }}
      />
    </td>
  );
}
