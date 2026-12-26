import assert from 'node:assert/strict';

/** 直接寫入警報規則；來源為 [{ pointId, activeValue }]。回傳規則識別碼。 */
export async function insertAlarmRule(database, { name, category, priority = 1, pagePath = null, icon = null, sources }) {
  const id = crypto.randomUUID();
  await database.query(
    'INSERT INTO scada_alarm_rules (id, name, category, priority, page_path, icon) VALUES ($1, $2, $3, $4, $5, $6)',
    [id, name, category, priority, pagePath, icon]);
  await database.query(
    `INSERT INTO scada_alarm_sources (rule_id, point_id, active_value)
     SELECT $1, * FROM unnest($2::uuid[], $3::double precision[])`,
    [id, sources.map(source => source.pointId), sources.map(source => source.activeValue)]);
  return id;
}

/** 直接寫入由另一個點位換算的點位，與來源屬同一個模組；rule 為解碼參數（不含來源）。 */
export async function insertDecodedPoint(database, { id, name, source, rule }) {
  const { rowCount } = await database.query(
    `INSERT INTO scada_points (id, device_id, name, enabled, is_calculated)
     SELECT $1, device_id, $2, true, true FROM scada_points WHERE id = $3`, [id, name, source]);
  assert.equal(rowCount, 1, '找不到來源點位');
  await database.query('INSERT INTO scada_point_decoding (point_id, revision, definition) VALUES ($1, 1, $2)',
    [id, JSON.stringify(rule)]);
  await database.query(
    `INSERT INTO scada_point_decoding_sources (point_id, role, ordinal, source_point_id) VALUES ($1, 'value', 0, $2)`,
    [id, source]);
}
