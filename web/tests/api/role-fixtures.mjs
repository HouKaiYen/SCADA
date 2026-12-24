import { randomUUID } from 'node:crypto';

/** 模擬模式建立的示範點位與其位址；多個情境共用它驗證讀值與位址。 */
export async function demoPoint(database) {
  const { rows: [point] } = await database.query(`
    SELECT point.id, binding.address FROM scada_points point
    JOIN scada_point_bindings binding ON binding.point_id = point.id
    WHERE point.name = 'Simulated measurement' LIMIT 1`);
  return point;
}

/** 建立一個子系統使用的頁面並放上空白圖控版面，供授權與即時情境使用。 */
export async function createSubsystemGraphic(database, subsystem) {
  const pageId = randomUUID();
  await database.query(
    'INSERT INTO site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [pageId, 'role-fixture-' + pageId.slice(0, 8)]);
  const created = await database.query(
    'INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0) ON CONFLICT (id) DO NOTHING', [subsystem]);
  await database.query(
    'INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, pageId]);
  const slug = `${subsystem}-${pageId}`;
  await database.query(
    `INSERT INTO scada_graphic_pages (slug, title, version, layout) VALUES ($1, 'fixture', 1, '{"positions":[],"lights":[]}')`,
    [slug]);
  return {
    pageId,
    slug,
    layout: `/api/subsystem-graphics/${subsystem}/pages/${pageId}`,
    screen: `page:${subsystem}:${pageId}`,
    async remove() {
      await database.query('DELETE FROM scada_graphic_pages WHERE slug = $1', [slug]);
      await database.query('DELETE FROM site_subsystem_pages WHERE page_id = $1', [pageId]);
      await database.query('DELETE FROM site_pages WHERE id = $1', [pageId]);
      // 子系統若是本情境新增的，一併移除，不影響後續案場配置情境
      if (created.rowCount === 1) await database.query('DELETE FROM site_subsystems WHERE id = $1', [subsystem]);
    },
  };
}

/** 角色儲存內容：子系統授權、設備例外與全案場開關。 */
export const roleBody = (name, { subsystems = [], devices = [], switches = [] } = {}) => ({ name, subsystems, devices, switches });
