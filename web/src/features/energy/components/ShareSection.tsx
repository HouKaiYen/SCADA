import { chartTheme, CompareBars, SharePie } from '@/shared/charts';
import { shareOf, type Subject } from '../model/energy-analysis';
import { format } from './format-amount';
import './energy-analysis.css';

export function ShareView({
  selected,
  total,
  valueOf,
  title,
  unit,
  colorOf,
}: {
  selected: readonly Subject[];
  total: Subject | undefined;
  valueOf: (subject: Subject) => number | null;
  title: string;
  unit: string;
  colorOf: (id: string) => string;
}) {
  const share = shareOf(selected, total, valueOf);
  const bars =
    total && !selected.includes(total) ? [total, ...selected] : selected;
  return (
    <div className="analysis__charts">
      <section className="panel" aria-label={title}>
        <h3>{title}</h3>
        <CompareBars
          label={title}
          categories={bars.map(({ name }) => name)}
          unit={unit}
          series={[
            {
              name: title,
              values: bars.map((item) => valueOf(item) ?? undefined),
              colors: bars.map(({ id }) => colorOf(id)),
            },
          ]}
        />
      </section>
      <section className="panel" aria-label="佔比">
        <h3>
          佔比 · {total ? `${total.name} = 100%` : '勾選加總 = 100%'}
          {share.total !== undefined && (
            <small>
              {format(share.total)} {unit}
            </small>
          )}
        </h3>
        {share.slices.length > 0 ? (
          <SharePie
            label="佔比"
            unit={unit}
            slices={share.slices.map((slice) => ({
              ...slice,
              color:
                slice.id === undefined ? chartTheme.neutral : colorOf(slice.id),
            }))}
          />
        ) : (
          <p className="analysis__warn">
            {share.total === undefined
              ? '總表沒有資料，無法計算佔比。'
              : '勾選的表都沒有資料，無法計算佔比。'}
          </p>
        )}
        {share.missing.length > 0 && share.slices.length > 0 && (
          <p className="analysis__warn">
            沒有資料、未列入佔比：
            {share.missing.map(({ name }) => name).join('、')}
          </p>
        )}
        {share.overlap && (
          <p className="analysis__warn">
            勾選的表彼此重疊，加總超過總表，比例僅供參考。
          </p>
        )}
        {share.outside.length > 0 && (
          <p className="energy__hint">
            不在總表內、只列在長條圖：
            {share.outside.map(({ name }) => name).join('、')}
          </p>
        )}
        {!total && (
          <p className="energy__hint">未指定總表，看不出未勾選部分的用量。</p>
        )}
      </section>
    </div>
  );
}
