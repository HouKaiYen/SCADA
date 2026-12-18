import { randomUUID } from 'node:crypto';

/**
 * 建立一個屬於子系統的圖控頁（slug 為「子系統代碼-頁面識別碼」），內容複製自既有圖控，
 * 供角色授權情境使用：授權以子系統為單位，舊 slug 的圖控只有工程人員能看。
 */
export async function createSubsystemGraphic(database, subsystem, source = 'demo-fan') {
  const pageId = randomUUID();
  const slug = `${subsystem}-${pageId}`;
  await database.query(
    'INSERT INTO site_pages (id, name, sort_order) VALUES ($1, $2, 0)', [pageId, 'role-fixture-' + pageId.slice(0, 8)]);
  const created = await database.query(
    'INSERT INTO site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0) ON CONFLICT (id) DO NOTHING', [subsystem]);
  await database.query(
    'INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystem, pageId]);
  await database.query(
    `INSERT INTO scada_graphic_pages (slug, title, version, layout, media_type, background)
     SELECT $1, title, version, layout, media_type, background FROM scada_graphic_pages WHERE slug = $2`, [slug, source]);
  return {
    slug,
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
