import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccountsStep } from '@/features/accounts/AccountsStep';
import { AlarmStep } from '@/features/alarms/AlarmStep';
import { CommunicationStep } from '@/features/communication/CommunicationStep';
import { AssignmentStep } from '@/features/io/AssignmentStep';
import { ScheduleAutomationTabs } from '@/features/automation/ScheduleAutomationTabs';
import { loadSiteConfig } from '@/features/site/site-floor-store';
import { PreviewSubsystemList } from '@/features/subsystems/PreviewSubsystemList';
import { PreviewSubsystemSettings } from '@/features/subsystems/PreviewSubsystems';
import {
  isConfigured,
  subsystems,
} from '@/features/subsystems/preview-subsystems';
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
import { PageBarPortal } from '@/shared/ui/PageBarSlot';
import './engineering-setup.css';

const statusLabels: Record<StepStatus, { icon: string; text: string }> = {
  done: { icon: '✓', text: '已完成' },
  todo: { icon: '!', text: '未完成' },
  none: { icon: '•', text: '可設定' },
  pending: { icon: '…', text: '建置中' },
};

const leaveMessage = '子系統及頁面有未儲存的變更，確定要離開嗎？';

function readStatuses() {
  const config = loadSiteConfig(subsystems.map((item) => item.id));
  return stepStatuses({
    siteReady: isSiteReady({
      floorCount: config.floors.length,
      enabledCount: subsystems.filter((item) => isConfigured(item.id)).length,
    }),
  });
}

function stepFromUrl(statuses: Record<StepKey, StepStatus>) {
  return (
    parseStepKey(new URLSearchParams(window.location.search).get('step')) ??
    defaultStep(statuses)
  );
}

/** 網址指定要開啟的設備與點位，只用於 ③ 設備與點位。 */
type PointTarget = { readonly equipment?: string; readonly point?: string };

function targetFromUrl(): PointTarget {
  const query = new URLSearchParams(window.location.search);
  return {
    equipment: query.get('equipment') ?? undefined,
    point: query.get('point') ?? undefined,
  };
}

function stepUrl(key: StepKey, { equipment, point }: PointTarget = {}) {
  const query = new URLSearchParams({ step: key });
  if (key === 'points' && equipment) {
    query.set('equipment', equipment);
    if (point) query.set('point', point);
  }
  return `/engineering?${query}`;
}

/** 工程區建置流程：單一頁面依步驟切換。 */
export function EngineeringSetup() {
  const [statuses, setStatuses] = useState(readStatuses);
  const [current, setCurrent] = useState(() => stepFromUrl(statuses));
  const [target, setTarget] = useState(targetFromUrl);
  const dirty = useRef(false);
  const stepList = useRef<HTMLOListElement>(null);

  useEffect(() => {
    stepList.current
      ?.querySelector('[aria-current="step"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [current]);

  useEffect(() => {
    window.history.replaceState(null, '', stepUrl(current, target));
    // 只在進入頁面時補上網址中的步驟
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onPopState() {
      const next = stepFromUrl(readStatuses());
      if (dirty.current && next !== 'floors' && !window.confirm(leaveMessage)) {
        window.history.pushState(null, '', stepUrl('floors'));
        return;
      }
      dirty.current = false;
      setTarget(targetFromUrl());
      setCurrent(next);
    }
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (dirty.current) event.preventDefault();
    }
    window.addEventListener('popstate', onPopState);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  function go(key: StepKey, next: PointTarget = {}) {
    if (key === current) return;
    if (dirty.current && !window.confirm(leaveMessage)) return;
    dirty.current = false;
    window.history.pushState(null, '', stepUrl(key, next));
    setTarget(next);
    setCurrent(key);
    window.scrollTo({ top: 0 });
  }

  const index = setupSteps.findIndex((step) => step.key === current);
  const step = setupSteps[index];
  const previous = setupSteps[index - 1];
  const next = setupSteps[index + 1];
  const blocker = blockingStep(current, statuses);

  return (
    <div className="setup">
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
    case 'floors':
      return (
        <PreviewSubsystemSettings
          onDirtyChange={onDirtyChange}
          onSaved={onSaved}
          equipmentHref={(equipment) => stepUrl('points', { equipment })}
          onOpenEquipment={(equipment) => onOpenPoint({ equipment })}
        />
      );
    case 'communication':
      return <CommunicationStep />;
    case 'points':
      return (
        <AssignmentStep
          key={`${target.equipment}/${target.point}`}
          initialEquipment={target.equipment}
          initialPoint={target.point}
        />
      );
    case 'graphics':
      return (
        <div className="overview">
          <PreviewSubsystemList editing />
        </div>
      );
    case 'alarms':
      return (
        <AlarmStep
          pointHref={(equipment, point) =>
            stepUrl('points', { equipment, point })
          }
          onOpenPoint={(equipment, point) => onOpenPoint({ equipment, point })}
        />
      );
    case 'schedules':
      return <ScheduleAutomationTabs editing />;
    case 'accounts':
      return <AccountsStep />;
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

/** 舊網址導向建置流程的步驟。 */
export function RedirectToStep({ step }: { step: StepKey }) {
  useEffect(() => {
    window.location.replace(stepUrl(step));
  }, [step]);
  return <p>正在前往建置流程…</p>;
}
