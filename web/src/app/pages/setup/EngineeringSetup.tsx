import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useBlocker, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AccountsPage } from '@/features/accounts';
import { AlarmPage } from './AlarmPage';
import { CommunicationPage } from './CommunicationPage';
import { AssignmentPage } from './AssignmentPage';
import { DataStoragePage } from './DataStoragePage';
import { ScheduleAutomationTabs } from '../ScheduleAutomationTabs';
import { schedulesQuery } from '@/features/schedules';
import { rulesQuery } from '@/features/automation';
import { currentSiteConfig } from '@/features/site';
import { loadEquipmentData } from '@/features/equipment';
import {
  SubsystemList,
  hasPages,
  isConfigured,
  subsystems,
} from '@/features/subsystems';
import { SubsystemSettingsPage } from './SubsystemSettingsPage';
import {
  blockingStep,
  defaultStep,
  isSiteReady,
  parseStepKey,
  setupSteps,
  stepStatuses,
  type SetupStep,
  type StepKey,
  type StepStatus,
} from './setup-steps';
import { ConfirmDialog, PageBarPortal } from '@/shared/ui';
import './engineering-setup.css';

const statusLabels: Record<StepStatus, { icon: string; text: string }> = {
  done: { icon: '✓', text: '已完成' },
  todo: { icon: '!', text: '未完成' },
  none: { icon: '•', text: '可設定' },
  pending: { icon: '…', text: '建置中' },
};

const leaveMessage = '子系統及頁面有未儲存的變更，確定要離開嗎？';

function readStatuses() {
  const config = currentSiteConfig();
  return stepStatuses({
    siteReady: isSiteReady({
      floorCount: config.pages.length,
      enabledCount: subsystems.filter((item) => isConfigured(item.id)).length,
    }),
  });
}

/** 網址指定要開啟的設備與點位，只用於 ③ 設備與點位。 */
type PointTarget = { readonly equipment?: string; readonly point?: string };

function stepUrl(key: StepKey, { equipment, point }: PointTarget = {}) {
  const query = new URLSearchParams({ step: key });
  if (key === 'points' && equipment) {
    query.set('equipment', equipment);
    if (point) query.set('point', point);
  }
  return `/engineering?${query}`;
}

/** 工程區建置流程：單一頁面依步驟切換，步驟與 ③ 的設備、點位存在網址。 */
export function EngineeringSetup() {
  // ③ 取消控制或刪除點位前要列出引用它的排程
  useQuery(schedulesQuery);
  useQuery(rulesQuery);
  const [statuses, setStatuses] = useState(readStatuses);
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const current = parseStepKey(search.get('step')) ?? defaultStep(statuses);
  const target: PointTarget = {
    equipment: search.get('equipment') ?? undefined,
    point: search.get('point') ?? undefined,
  };
  const dirty = useRef(false);
  const stepList = useRef<HTMLOListElement>(null);

  useEffect(() => {
    stepList.current
      ?.querySelector('[aria-current="step"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [current]);

  // 網址沒有步驟時補上目前步驟
  const hasStep = search.has('step');
  useEffect(() => {
    if (!hasStep) navigate(stepUrl(current, target), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStep]);

  // 子系統及頁面有未儲存的變更時，切換步驟或離開工程區前確認；關閉或重新整理由瀏覽器確認
  const leave = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty.current &&
      currentLocation.pathname + currentLocation.search !==
        nextLocation.pathname + nextLocation.search,
  );
  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (dirty.current) event.preventDefault();
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  function go(key: StepKey, next: PointTarget = {}) {
    if (key === current) return;
    navigate(stepUrl(key, next));
    window.scrollTo({ top: 0 });
  }

  const index = setupSteps.findIndex((step) => step.key === current);
  const step = setupSteps[index];
  const previous = setupSteps[index - 1];
  const next = setupSteps[index + 1];
  const blocker = blockingStep(current, statuses);

  return (
    <div className="setup">
      {leave.state === 'blocked' && (
        <ConfirmDialog
          action="放棄並離開"
          message={leaveMessage}
          danger
          onAnswer={(accepted) => {
            if (accepted) {
              dirty.current = false;
              leave.proceed();
            } else leave.reset();
          }}
        />
      )}
      <PageBarPortal>
        <nav className="setup-steps" aria-label="建置步驟">
          <ol ref={stepList}>
            {setupSteps.map((item) => {
              const status = statusLabels[statuses[item.key]];
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    data-status={statuses[item.key]}
                    aria-current={item.key === current ? 'step' : undefined}
                    title={`${item.number}. ${item.title}：${status.text}`}
                    onClick={() => go(item.key)}
                  >
                    <span className="setup-step-number" aria-hidden="true">
                      {item.number}
                    </span>
                    {item.title}
                    <span className="setup-step-status" aria-hidden="true">
                      {status.icon}
                    </span>
                    <span className="setup-sr-only">（{status.text}）</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </PageBarPortal>

      <h2 className="setup-sr-only">
        {step.number}. {step.title}（{statusLabels[statuses[step.key]].text}）
      </h2>

      {blocker && (
        <p className="setup-notice" role="note">
          建議先完成{' '}
          <a
            href={stepUrl(blocker.key)}
            onClick={(event) => {
              event.preventDefault();
              go(blocker.key);
            }}
          >
            {blocker.number}. {blocker.title}
          </a>
          ，此步驟會用到它的設定。
        </p>
      )}

      <StepContent
        step={step}
        target={target}
        onOpenPoint={(next) => go('points', next)}
        onDirtyChange={(value) => {
          dirty.current = value;
        }}
        onSaved={() => setStatuses(readStatuses())}
      />

      <footer className="setup-pager">
        <button
          type="button"
          disabled={!previous}
          onClick={() => previous && go(previous.key)}
        >
          ← 上一步{previous ? `：${previous.title}` : ''}
        </button>
        <button
          type="button"
          className="primary"
          disabled={!next}
          onClick={() => next && go(next.key)}
        >
          下一步{next ? `：${next.title}` : ''} →
        </button>
      </footer>
    </div>
  );
}

/** 圖控管理卡片上的內容：這個子系統有幾頁、幾台設備。 */
function GraphicsSummary({ id }: { id: string }) {
  const pages = (currentSiteConfig().subsystemPages[id] ?? []).length;
  const equipment = loadEquipmentData().equipment.filter(
    ({ subsystemId }) => subsystemId === id,
  ).length;
  return (
    <small>
      {hasPages(id) && `${pages} 頁・`}
      {equipment} 台設備
    </small>
  );
}

function StepContent({
  step,
  target,
  onOpenPoint,
  onDirtyChange,
  onSaved,
}: {
  step: SetupStep;
  target: PointTarget;
  onOpenPoint: (target: PointTarget) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: () => void;
}): ReactNode {
  switch (step.key) {
    case 'pages':
      return (
        <SubsystemSettingsPage
          onDirtyChange={onDirtyChange}
          onSaved={onSaved}
          equipmentHref={(equipment) => stepUrl('points', { equipment })}
          onOpenEquipment={(equipment) => onOpenPoint({ equipment })}
        />
      );
    case 'communication':
      return <CommunicationPage />;
    case 'points':
      return (
        <AssignmentPage
          key={`${target.equipment}/${target.point}`}
          initialEquipment={target.equipment}
          initialPoint={target.point}
        />
      );
    case 'graphics':
      return (
        <div className="overview">
          <SubsystemList editing detail={(id) => <GraphicsSummary id={id} />} />
        </div>
      );
    case 'alarms':
      return (
        <AlarmPage
          pointHref={(equipment, point) =>
            stepUrl('points', { equipment, point })
          }
          onOpenPoint={(equipment, point) => onOpenPoint({ equipment, point })}
        />
      );
    case 'schedules':
      return <ScheduleAutomationTabs editing />;
    case 'accounts':
      return <AccountsPage />;
    case 'storage':
      return <DataStoragePage />;
    default:
      return (
        <section className="panel setup-placeholder">
          <p>
            <strong>此步驟建置中。</strong>完成後將在這裡設定：
          </p>
          <ul>
            {step.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      );
  }
}
