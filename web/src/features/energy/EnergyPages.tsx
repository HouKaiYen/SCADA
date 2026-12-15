import { PageTabs } from '@/shared/ui/PageTabs';
import type { MeterKind } from '@/features/io/io';
import { meterKindNames } from '@/features/io/meter';

/** 能源管理的電表、水表兩個頁面。 */
export function EnergyPages({
  base,
  current,
  onLeave,
}: {
  base: string;
  current: MeterKind;
  onLeave?: () => boolean;
}) {
  const hrefs = { electric: base, water: `${base}/water` };
  return (
    <PageTabs
      label="能源管理頁面"
      pages={[
        { href: hrefs.electric, name: meterKindNames.electric },
        { href: hrefs.water, name: meterKindNames.water },
      ]}
      current={hrefs[current]}
      onLeave={onLeave}
    />
  );
}
