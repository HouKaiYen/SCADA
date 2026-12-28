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
    'INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [pageId, 'role-fixture-' + pageId.slice(0, 8)]);
  // 先跑過的情境可能留下停用的子系統；結束時恢復原狀
  const { rows: [before] } = await database.query('SELECT enabled FROM scada_site_subsystems WHERE id = $1', [subsystem]);
  await database.query(`INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
    ON CONFLICT (id) DO UPDATE SET enabled = true`, [subsystem]);
  await database.query(
    'INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, pageId]);
  await database.query(
    `INSERT INTO scada_graphic_pages (subsystem_id, page_id, version, layout) VALUES ($1, $2, 1, '{"lights":[]}')`,
    [subsystem, pageId]);
  return {
    pageId,
    slug: `${subsystem}-${pageId}`,
    layout: `/api/subsystem-graphics/${subsystem}/pages/${pageId}`,
    screen: `page:${subsystem}:${pageId}`,
    async remove() {
      await database.query('DELETE FROM scada_site_subsystem_pages WHERE page_id = $1', [pageId]);
      await database.query('DELETE FROM scada_site_pages WHERE id = $1', [pageId]);
      // 子系統若是本情境新增的，一併移除，不影響後續案場配置情境
      if (!before) await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [subsystem]);
      else await database.query('UPDATE scada_site_subsystems SET enabled = $2 WHERE id = $1', [subsystem, before.enabled]);
    },
  };
}

/** 角色儲存內容：子系統授權、設備例外與全案場開關。 */
export const roleBody = (name, { subsystems = [], devices = [], switches = [] } = {}) => ({ name, subsystems, devices, switches });

/** 帳密請求每分鐘有次數上限；排在其他情境之後的登入可能剛好用完，依 Retry-After 等下一個時段。 */
export async function unthrottled(send) {
  for (;;) {
    const response = await send();
    if (response.status !== 429) return response;
    await new Promise((resolve) => setTimeout(resolve, (Number(response.headers.get('retry-after')) || 5) * 1000));
  }
}
