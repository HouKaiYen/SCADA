import { PageTabs } from '@/shared/ui';
import { type MeterKind, meterKindNames } from '@/features/equipment';

/** 能源管理的電表、水表頁面；工程區另有維護單價的費率頁。 */
export function EnergyPages({
  current,
  engineering = false,
  onLeave,
}: {
  current: MeterKind | 'tariffs';
  engineering?: boolean;
  onLeave?: () => true | Promise<boolean>;
}) {
  const base = engineering
    ? '/engineering/graphics/energy'
    : '/monitoring/subsystems/energy';
  const hrefs = {
    electric: base,
    water: `${base}/water`,
    tariffs: `${base}/tariffs`,
  };
  return (
    <PageTabs
      label="能源管理頁面"
      pages={[
        { href: hrefs.electric, name: meterKindNames.electric },
        { href: hrefs.water, name: meterKindNames.water },
        ...(engineering ? [{ href: hrefs.tariffs, name: '費率' }] : []),
      ]}
      current={hrefs[current]}
      onLeave={onLeave}
    />
  );
}
