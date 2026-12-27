import { useQuery } from '@tanstack/react-query';
import { ConflictError } from '@/shared/api';
import { sortByOrder } from '@/shared/lib';
import {
  ConflictNotice,
  FormErrors,
  LoadError,
  LoadingBlock,
  PageSave,
} from '@/shared/ui';
import { loadEquipmentData } from '@/features/equipment';
import {
  DisplacedEquipmentDialog,
  RemoveLayoutsDialog,
  describePath,
  siteQuery,
  PublicViewSection,
  SiteBasicsSection,
  SitePageList,
  SubsystemPageMatrix,
  type SiteSettings,
  subsystemName,
  useSubsystemSettings,
  pageUsers,
  selectAllWhenEmpty,
} from '@/features/site';
import { hasPages, subsystems } from '@/features/subsystems';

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
  onOpenEquipment,
  ...options
}: Props & {
  saved: SiteSettings;
  reload: () => Promise<SiteSettings | undefined>;
}) {
  const { saved } = options;
  const {
    draft,
    update,
    dirty,
    status,
    saving,
    error,
    pageErrors,
    rowErrors,
    submit,
    reloadLatest,
    displaced,
    closeDisplaced,
    layouts,
    closeLayouts,
  } = useSubsystemSettings({
    ...options,
    loadEquipment: () => loadEquipmentData().equipment,
  });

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
        errors={pageErrors}
        usersOf={(pageId) =>
          pageUsers(pageId, draft.subsystemPages).map(subsystemName)
        }
        onChange={(pages) => update({ pages })}
      />
      <SubsystemPageMatrix
        pages={draft.pages}
        subsystems={sortByOrder(subsystems, draft.order, ({ id }) => id)}
        onOrderChange={(order) => update({ order })}
        subsystemPages={draft.subsystemPages}
        enabled={draft.enabled}
        errors={rowErrors}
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
        <ConflictNotice error={error} onReload={() => void reloadLatest()} />
        <FormErrors
          error={error instanceof ConflictError ? undefined : error}
          labelOf={(path) => describePath(path, draft, subsystemName)}
        />
      </div>
      <PageSave
        dirty={dirty}
        saving={saving}
        status={status}
        error={dirty ? status : ''}
        onSave={() => submit()}
      />
      {layouts.length > 0 && (
        <RemoveLayoutsDialog
          places={layouts}
          onConfirm={() => {
            closeLayouts();
            void submit(true);
          }}
          onClose={closeLayouts}
        />
      )}
      {displaced.length > 0 && (
        <DisplacedEquipmentDialog
          rows={displaced}
          onOpen={onOpenEquipment}
          onClose={closeDisplaced}
        />
      )}
    </form>
  );
}
