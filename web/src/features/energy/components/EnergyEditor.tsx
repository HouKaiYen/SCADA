import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { type MeterKind, meterKindNames } from '@/features/equipment';
import { energySettingsQuery, type EnergySettings } from '../api/energy-store';
import type { EnergyView } from '../model/energy-analysis';
import { useLeaveGuard } from '../hooks/use-leave-guard';
import { useMeterScreen } from '../hooks/use-meter-screen';
import { AnalysisViews, useAnalysisView } from './AnalysisViews';
import { CardOrderEditor } from './CardOrderEditor';
import { EnergyAnalysis } from './EnergyAnalysis';
import { EnergyGate } from './EnergyGate';
import { EnergyPages } from './EnergyPages';
import { LoadSheddingSettings } from './LoadSheddingSettings';
import { VirtualMeterSettings } from './VirtualMeterSettings';
import './energy.css';

/** 工程區能源管理圖控：電表與水表的卡片、虛擬電表、需量卸載與分析，各自一頁。 */
export function EnergyEditor({ kind }: { kind: MeterKind }) {
  // 卡片預覽顯示伺服器的即時讀值；讀不到時照樣可以編輯
  useMeterScreen(kind);
  return (
    <EnergyGate>
      {(settings) => <Editor kind={kind} settings={settings} />}
    </EnergyGate>
  );
}

function Editor({
  kind,
  settings,
}: {
  kind: MeterKind;
  settings: EnergySettings;
}) {
  const [view, setView] = useAnalysisView<EnergyView>(kind, true);
  const { onDirtyChange, canLeave } = useLeaveGuard();
  return (
    <div className="energy" data-wide>
      <div className="energy__toolbar">
        <EnergyPages engineering current={kind} onLeave={canLeave} />
        <AnalysisViews
          kind={kind}
          engineering
          current={view}
          onChange={async (next) => {
            if (await canLeave()) setView(next);
          }}
        />
        {view === 'cards' && (
          <Link to="/engineering?step=points">
            ＋ 到「設備與點位」新增{meterKindNames[kind]}
          </Link>
        )}
      </div>
      <ViewContent
        kind={kind}
        view={view}
        settings={settings}
        onDirtyChange={onDirtyChange}
      />
    </div>
  );
}

function ViewContent({
  kind,
  view,
  settings,
  onDirtyChange,
}: {
  kind: MeterKind;
  view: EnergyView;
  settings: EnergySettings;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const reload = () =>
    queryClient.refetchQueries({ queryKey: energySettingsQuery.queryKey });
  switch (view) {
    case 'cards':
      return (
        <CardOrderEditor
          key={kind}
          kind={kind}
          settings={settings}
          onReload={reload}
          onDirtyChange={onDirtyChange}
        />
      );
    case 'virtual':
      return (
        <VirtualMeterSettings
          saved={settings.virtualMeters}
          onReload={reload}
          onDirtyChange={onDirtyChange}
        />
      );
    case 'shedding':
      return (
        <LoadSheddingSettings
          virtuals={settings.virtualMeters}
          onDirtyChange={onDirtyChange}
        />
      );
    default:
      return (
        <EnergyAnalysis
          kind={kind}
          view={view}
          settings={settings}
          engineering
        />
      );
  }
}
