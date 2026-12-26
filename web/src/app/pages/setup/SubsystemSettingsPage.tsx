import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ConflictError } from '@/shared/api';
import { sortByOrder } from '@/shared/lib';
import {
  ConflictNotice,
  FormErrors,
  LoadError,
  LoadingBlock,
} from '@/shared/ui';
import { loadEquipmentData } from '@/features/equipment';
import {
  DisplacedEquipmentDialog,
  type DisplacedRow,
  displacedEquipment,
  serverDisplaced,
  serverLayouts,
  RemoveLayoutsDialog,
  describePath,
  serverFieldErrors,
  siteQuery,
  SitePageList,
  SubsystemPageMatrix,
  type SiteSettings,
  useSaveSite,
  pageUsers,
  selectAllWhenEmpty,
  validatePageNames,
} from '@/features/site';
import { hasPages, subsystems } from '@/features/subsystems';
import { PublicViewSection } from './PublicViewSection';
import { SiteBasicsSection } from './SiteBasicsSection';

const subsystemIds = subsystems.map((item) => item.id);

type Draft = SiteSettings;

function subsystemErrors(draft: Draft) {
  return Object.fromEntries(
    subsystemIds
      .filter(
        (id) =>
          draft.enabled[id] &&
          hasPages(id) &&
          (draft.subsystemPages[id] ?? []).length === 0,
      )
      .map((id) => [id, '已啟用的子系統至少需配置一個頁面']),
  );
}

const nameOf = (id: string) =>
  subsystems.find((item) => item.id === id)?.name ?? id;

/** 這次變更會影響的設備；位置以已儲存的設定顯示，頁面可能已從草稿刪除。 */
function displacedRows(
  saved: Draft,
  draft: Draft,
  equipmentHref: (id: string) => string,
): DisplacedRow[] {
  return displacedEquipment(loadEquipmentData().equipment, saved, draft).map(
    (item) => {
      const { id, subsystemId, pageId } = item.equipment;
      const floor = saved.pages.find((entry) => entry.id === pageId);
      return {
        ...item,
        place: `${nameOf(subsystemId)}／${floor?.name ?? '未指定頁面'}`,
        href: equipmentHref(id),
      };
    },
  );
}

type Props = {
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: () => void;
  equipmentHref: (equipmentId: string) => string;
  onOpenEquipment: (equipmentId: string) => void;
};

/** 子系統及頁面：案場頁面與子系統頁面配置，讀寫伺服器上的案場配置。 */
export function SubsystemSettingsPage(props: Props) {
  const site = useQuery(siteQuery);
  if (site.isError && !site.data)
    return (
      <LoadError
        what="案場配置"
        error={site.error}
        onRetry={() => void site.refetch()}
      />
    );
  if (!site.data) return <LoadingBlock what="案場配置" minHeight={200} />;
  return (
    <SubsystemSettingsForm
      {...props}
      saved={site.data}
      reload={async () => (await site.refetch()).data}
    />
  );
}

function SubsystemSettingsForm({
  saved,
  reload,
  onDirtyChange,
  onSaved,
  equipmentHref,
  onOpenEquipment,
}: Props & {
  saved: SiteSettings;
  reload: () => Promise<SiteSettings | undefined>;
}) {
  const [draft, setDraft] = useState<Draft>(saved);
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [status, setStatus] = useState('');
  const [displaced, setDisplaced] = useState<readonly DisplacedRow[]>([]);
  const [layouts, setLayouts] = useState<readonly string[]>([]);
  const save = useSaveSite();

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const floorErrors = validatePageNames(draft.pages);
  const rowErrors = subsystemErrors(draft);
  const hasErrors =
    Object.keys(floorErrors).length > 0 || Object.keys(rowErrors).length > 0;
  // 伺服器的錯誤路徑以送出時的清單順序為準，內容一改就不再對應，隨即清除
  const server = serverFieldErrors(save.error, draft);

  function update(next: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...next }));
    setDirty(true);
    setStatus('');
    save.reset();
  }

  async function submit(removeLayouts?: boolean) {
    if (save.isPending) return;
    setAttempted(true);
    if (hasErrors) {
      setStatus('尚有錯誤，設定未儲存。');
      return;
    }
    const rows = displacedRows(saved, draft, equipmentHref);
    if (rows.length > 0) {
      setDisplaced(rows);
      setStatus(`還有 ${rows.length} 台設備使用中，設定未儲存。`);
      return;
    }
    try {
      const result = await save.mutateAsync({ draft, removeLayouts });
      setDraft(result);
      setDirty(false);
      setAttempted(false);
      setStatus('已儲存。監控總覽與圖控將依配置顯示。');
      onSaved?.();
    } catch (error) {
      // 本機清單過時，例如另一位工程人員剛新增設備
      const refused = serverDisplaced(error, equipmentHref);
      if (refused.length > 0) {
        setDisplaced(refused);
        setStatus(`還有 ${refused.length} 台設備使用中，設定未儲存。`);
        save.reset();
        return;
      }
      const affected = serverLayouts(error);
      if (affected.length > 0) {
        setLayouts(affected);
        setStatus('設定未儲存。');
        save.reset();
        return;
      }
      setStatus(
        error instanceof ConflictError
          ? ''
          : '設定未儲存，請依上方提示修正後再試。',
      );
    }
  }

  async function reloadLatest() {
    const latest = await reload();
    if (!latest) return;
    setDraft(latest);
    setDirty(false);
    setAttempted(false);
    setStatus('已重新讀取最新的案場配置。');
    save.reset();
  }

  return (
    <form
      className="overview site-setup"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <SitePageList
        pages={draft.pages}
        errors={{ ...server.pages, ...(attempted ? floorErrors : {}) }}
        usersOf={(pageId) =>
          pageUsers(pageId, draft.subsystemPages).map(nameOf)
        }
        onChange={(pages) => update({ pages })}
      />
      <SubsystemPageMatrix
        pages={draft.pages}
        subsystems={sortByOrder(subsystems, draft.order, ({ id }) => id)}
        onOrderChange={(order) => update({ order })}
        subsystemPages={draft.subsystemPages}
        enabled={draft.enabled}
        errors={{ ...server.rows, ...(attempted ? rowErrors : {}) }}
        onPagesChange={(subsystemPages) => update({ subsystemPages })}
        onEnabledChange={(id, value) =>
          update({
            enabled: { ...draft.enabled, [id]: value },
            subsystemPages:
              value && hasPages(id)
                ? selectAllWhenEmpty(draft.subsystemPages, id, draft.pages)
                : draft.subsystemPages,
          })
        }
      />
      <SiteBasicsSection name={saved.name ?? ''} />
      <PublicViewSection
        subsystems={sortByOrder(subsystems, draft.order, ({ id }) => id).filter(
          ({ id }) => draft.enabled[id],
        )}
      />
      <div className="wide site-settings-errors">
        <ConflictNotice
          error={save.error}
          onReload={() => void reloadLatest()}
        />
        <FormErrors
          error={save.error instanceof ConflictError ? undefined : save.error}
          labelOf={(path) => describePath(path, draft, nameOf)}
        />
      </div>
      <div className="wide site-settings-actions">
        <button className="primary" disabled={save.isPending}>
          {save.isPending ? '儲存中…' : '儲存案場配置'}
        </button>
        <output aria-live="polite">
          {status || (dirty ? '有未儲存的變更。' : '')}
        </output>
      </div>
      {layouts.length > 0 && (
        <RemoveLayoutsDialog
          places={layouts}
          onConfirm={() => {
            setLayouts([]);
            void submit(true);
          }}
          onClose={() => setLayouts([])}
        />
      )}
      {displaced.length > 0 && (
        <DisplacedEquipmentDialog
          rows={displaced}
          onOpen={onOpenEquipment}
          onClose={() => setDisplaced([])}
        />
      )}
    </form>
  );
}
