import { isConfigured, orderedSubsystems } from '@/features/subsystems';
import { isBoardPage, type SiteFloor } from '../model/site-floors';
import { loadSiteConfig } from './site-floor-store';

/** 某子系統的一張點位總表；內容依子系統與頁面各自保存。 */
export type BoardPageRef = {
  readonly subsystemId: string;
  readonly subsystemName: string;
  readonly page: SiteFloor;
};

/** 已啟用子系統配置的所有點位總表，依子系統順序。 */
export function boardPages(): BoardPageRef[] {
  const subsystems = orderedSubsystems().filter(({ id }) => isConfigured(id));
  const config = loadSiteConfig(subsystems.map(({ id }) => id));
  return subsystems.flatMap(({ id, name }) =>
    config.floors
      .filter(
        (page) =>
          isBoardPage(page) &&
          (config.subsystemFloors[id] ?? []).includes(page.id),
      )
      .map((page) => ({ subsystemId: id, subsystemName: name, page })),
  );
}
