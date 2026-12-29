import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { tariffPlansQuery } from '../api/tariff-rates';
import { useLeaveGuard } from '../hooks/use-leave-guard';
import { rateTables } from '../model/tariff-fields';
import { AnalysisSplit } from './AnalysisSplit';
import { EnergyPages } from './EnergyPages';
import { RatePlanCard } from './RatePlanCard';
import './energy.css';
import './tariff-rates.css';

const kinds = [
  { kind: 'electric', title: '電價（台電）' },
  { kind: 'water', title: '水價' },
] as const;

/** 工程區能源管理的「費率」分頁：左側選計價方案，右側維護生效日期與單價。 */
export function TariffRatesPage() {
  const guard = useLeaveGuard();
  return (
    <div className="energy" data-wide>
      <div className="energy__toolbar">
        <EnergyPages engineering current="tariffs" onLeave={guard.canLeave} />
      </div>
      <TariffRates {...guard} />
    </div>
  );
}

function TariffRates({
  canLeave,
  onDirtyChange,
}: ReturnType<typeof useLeaveGuard>) {
  const client = useQueryClient();
  const plans = useQuery(tariffPlansQuery);
  const [planId, setPlanId] = useState(rateTables[0]!.planId);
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
  const table = rateTables.find((item) => item.planId === planId)!;
  return (
    <AnalysisSplit
      sideLabel="選擇方案"
      side={kinds.map(({ kind, title }) => (
        <section key={kind}>
          <h3>{title}</h3>
          <div className="rates__plans">
            {rateTables
              .filter((item) => item.kind === kind)
              .map((item) => (
                <button
                  key={item.planId}
                  type="button"
                  aria-pressed={item.planId === planId}
                  onClick={async () => {
                    if (item.planId !== planId && (await canLeave()))
                      setPlanId(item.planId);
                  }}
                >
                  {item.title}
                </button>
              ))}
          </div>
        </section>
      ))}
    >
      <RatePlanCard
        key={planId}
        table={table}
        plan={plans.data.find(({ id }) => id === planId)!}
        reload={() => client.invalidateQueries(tariffPlansQuery)}
        onDirtyChange={onDirtyChange}
      />
      <p className="rates__note">
        內建電費取自台電 2025/10/01
        起實施的電價表，水費取自兩家自來水事業公告；標準型時間電價的每戶基本電費以三相計，代徵費用請依所在地確認。調整費率時新增一個版本，填開始生效的日期與新單價；本月跨生效日期的帳單會依日期分段計算。要用哪個電表或水表計費、顯示哪些計價方式，請到「電表」的電價分析與「水表」的水費分析設定。
      </p>
    </AnalysisSplit>
  );
}
