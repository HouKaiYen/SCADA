import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { tariffPlansQuery } from '../api/tariff-rates';
import { rateTables } from '../model/tariff-fields';
import { EnergyPages } from './EnergyPages';
import { RatePlanCard } from './RatePlanCard';
import './energy.css';
import './tariff-rates.css';

const kinds = [
  { kind: 'electric', title: '電價（台電）' },
  { kind: 'water', title: '水價' },
] as const;

/** 工程區能源管理的「費率」分頁：維護各計價方案的生效日期與單價。 */
export function TariffRatesPage() {
  return (
    <div className="energy">
      <div className="energy__toolbar">
        <EnergyPages engineering current="tariffs" />
      </div>
      <TariffRates />
    </div>
  );
}

function TariffRates() {
  const client = useQueryClient();
  const plans = useQuery(tariffPlansQuery);
  if (!plans.data)
    return plans.isError ? (
      <LoadError
        what="費率"
        error={plans.error}
        onRetry={() => void plans.refetch()}
      />
    ) : (
      <LoadingBlock what="費率" minHeight={200} />
    );
  const reload = () => client.invalidateQueries(tariffPlansQuery);
  return (
    <div className="rates">
      <p className="rates__note">
        內建電費取自台電 2025/10/01
        起實施的電價表，水費取自兩家自來水事業公告；標準型時間電價的每戶基本電費以三相計，代徵費用請依所在地確認。調整費率時新增一個版本，填開始生效的日期與新單價；本月跨生效日期的帳單會依日期分段計算。要用哪個電表或水表計費、顯示哪些計價方式，請到「電表」的電價分析與「水表」的水費分析設定。
      </p>
      {kinds.map(({ kind, title }) => (
        <div key={kind}>
          <h2>{title}</h2>
          <div className="rates__grid">
            {rateTables
              .filter((table) => table.kind === kind)
              .map((table) => (
                <RatePlanCard
                  key={table.planId}
                  table={table}
                  plan={plans.data.find(({ id }) => id === table.planId)!}
                  reload={reload}
                />
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}
