import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { energyContext, sleep } from './energy-context.mjs';

// 規格 history-retention、site-identity：保存期限、刪除後的目前值與可靠度累計，以及案場名稱。
async function verifyHistoryRetention({ client, url, administrator }) {
  const {
    send,
    status,
    ok,
    read,
    addEquipment,
    createUser,
    enableSubsystem,
    cleanup,
  } = await energyContext(client, url, administrator);
  const retention = '/api/history-retention';
  const {
    rows: [device],
  } = await client.query(
    `INSERT INTO scada_devices (category_code, name, protocol) VALUES ('communication-module', '保存期限模組', 'modbus') RETURNING id`,
  );
  const points = {};
  const fan = randomUUID();
  const addPoint = async (name, equipment) => {
    const id = (points[name] = randomUUID());
    // 不綁定通訊位址，採集不會另外寫入讀值
    await client.query(
      'INSERT INTO scada_points (id, device_id, name, enabled) VALUES ($1, $2, $3, false)',
      [id, device.id, name],
    );
    if (equipment)
      await client.query(
        `INSERT INTO scada_equipment_points
      (point_id, equipment_id, display_order, on_text, off_text, unit) VALUES ($1, $2, $3, '', '', '')`,
        [id, equipment, Object.keys(points).length],
      );
    return id;
  };
  const addSamples = (id, rows) =>
    client.query(
      `INSERT INTO scada_point_samples (point_id, sampled_at, value, quality, current_only)
    SELECT $1, now() - age::interval, value, 'good', false FROM unnest($2::text[], $3::float8[]) AS item(age, value)`,
      [id, rows.map(([age]) => age), rows.map(([, value]) => value)],
    );
  const values = async (id) =>
    (
      await client.query(
        'SELECT value FROM scada_point_samples WHERE point_id = $1 ORDER BY sampled_at',
        [id],
      )
    ).rows.map((row) => row.value);
  const until = async (check, label) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      if (await check()) return;
      await sleep(250);
    }
    assert.fail('逾時：' + label);
  };

  try {
    await enableSubsystem('hvac');
    const meter = await addEquipment('保存期限電表');
    await client.query(
      "INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ($1, '保存期限風機', 'hvac', 0)",
      [fan],
    );
    const history = [
      ['6 years', 1],
      ['4 years', 2],
      ['30 months', 3],
      ['18 months', 4],
      ['1 day', 5],
    ];
    await addSamples(await addPoint('溫度', fan), history);
    await addSamples(await addPoint('用電量', meter), history);
    await addSamples(await addPoint('久未變化'), [
      ['7 years', 0],
      ['4 years', 1],
    ]);

    // 每小時統計與讀值一起到期
    for (const name of ['溫度', '用電量'])
      await client.query(
        `INSERT INTO scada_point_hours (point_id, hour_at, minimum, average, maximum, good_seconds)
        SELECT $1, date_trunc('hour', now() - age::interval), 1, 1, 1, 3600 FROM unnest(ARRAY['4 years', '1 day']) AS item(age)`,
        [points[name]],
      );
    const hours = async (name) =>
      (await client.query('SELECT 1 FROM scada_point_hours WHERE point_id = $1', [points[name]])).rowCount;

    // 可靠度：四年前起運轉，其中一段過載；每 10 分鐘一筆心跳
    const [run, trip] = [
      await addPoint('運轉', fan),
      await addPoint('過載', fan),
    ];
    for (const [id, value] of [
      [run, '1'],
      [trip, `CASE WHEN n BETWEEN 100 AND 160 THEN 1 ELSE 0 END`],
    ])
      await client.query(
        `INSERT INTO scada_point_samples (point_id, sampled_at, value, quality, current_only)
        SELECT $1, now() - interval '4 years' + n * interval '10 minutes', ${value}, 'good', false FROM generate_series(0, 2000) AS n`,
        [id],
      );
    await client.query(
      `INSERT INTO scada_reliability_bindings
      (equipment_id, effective_at, operating_point_id, operating_value, fault_point_id, fault_value, valid_for_seconds)
      VALUES ($1, now() - interval '4 years', $2, 1, $3, 1, 1200)`,
      [fan, run, trip],
    );
    const reliability = async () =>
      (await read('/api/reliability/reports')).find(
        (item) => item.equipmentId === fan,
      );
    const before = await reliability();
    assert.ok(
      before.operatingSeconds > 0 && before.overloadSeconds > 0,
      JSON.stringify(before),
    );

    // 預設 3 年；範圍、確認、修訂號與權限
    const initial = await read(retention);
    assert.deepEqual([initial.pointYears, initial.energyYears], [3, 3]);
    const save = (body, cookie) =>
      send('PUT', retention, { revision: initial.revision, ...body }, cookie);
    for (const years of [0, 21, null]) {
      const { errors } = await ok(
        await save({ pointYears: years, energyYears: 3 }),
        400,
      );
      assert.match(errors.pointYears[0], /1 到 20 年/);
    }
    const shortened = { pointYears: 1, energyYears: 5 };
    assert.equal(
      (await ok(await save(shortened), 409)).code,
      'retentionShortened',
    );
    assert.equal((await values(points['溫度'])).length, 5, '未確認時不可刪除');
    const operator = await createUser('retention-operator', [
      { id: 'hvac', actions: ['view'] },
    ]);
    await status(
      403,
      await save({ ...shortened, confirmRemoval: true }, operator),
    );

    const saved = await ok(await save({ ...shortened, confirmRemoval: true }));
    assert.deepEqual(
      [saved.pointYears, saved.energyYears, saved.revision],
      [1, 5, initial.revision + 1],
    );
    await status(409, await save({ pointYears: 2, energyYears: 5 }));

    // 期限前的最後一筆保留，期限起點的值才查得到
    await until(
      async () => (await values(points['溫度'])).length === 2,
      '刪除過期讀值',
    );
    assert.deepEqual(await values(points['溫度']), [4, 5]);
    await until(async () => (await hours('溫度')) === 1, '刪除過期的每小時統計');
    await until(
      async () => (await values(points['久未變化'])).length === 1,
      '刪除久未變化點位的舊讀值',
    );
    assert.deepEqual(await values(points['久未變化']), [1], '目前值保留');
    assert.deepEqual(
      await values(points['用電量']),
      [1, 2, 3, 4, 5],
      '電表保存 5 年，期限前的最後一筆也保留',
    );
    assert.equal(await hours('用電量'), 2);
    console.log(
      'PASS: history-retention / 能源資料保存較久、縮短期限需確認、長期沒有變化的點位',
    );

    await until(
      async () => (await values(run)).length === 1,
      '刪除可靠度的舊讀值',
    );
    const after = await reliability();
    assert.deepEqual(
      [after.operatingSeconds, after.overloadSeconds],
      [before.operatingSeconds, before.overloadSeconds],
    );
    const {
      rows: [carried],
    } = await client.query(
      `SELECT extract(epoch FROM operating)::float8 AS operating,
      extract(epoch FROM overload)::float8 AS overload FROM scada_reliability_carryovers WHERE equipment_id = $1`,
      [fan],
    );
    assert.ok(
      Math.abs(carried.operating - before.operatingSeconds) < 1 &&
        Math.abs(carried.overload - before.overloadSeconds) < 1,
      JSON.stringify([carried, before]),
    );
    console.log('PASS: history-retention / 運轉超過保存期限的設備');

    // 案場名稱
    const name = async (cookie) =>
      (await read('/api/site/configuration', cookie)).name;
    await status(
      204,
      await send('PUT', '/api/site/configuration/name', {
        name: '  中山大樓 ',
      }),
    );
    assert.deepEqual(
      [await name(), await name(operator)],
      ['中山大樓', '中山大樓'],
    );
    await status(
      403,
      await send(
        'PUT',
        '/api/site/configuration/name',
        { name: '其他' },
        operator,
      ),
    );
    assert.match(
      (
        await ok(
          await send('PUT', '/api/site/configuration/name', {
            name: '長'.repeat(51),
          }),
          400,
        )
      ).errors.name[0],
      /50 字/,
    );
    await status(
      204,
      await send('PUT', '/api/site/configuration/name', { name: ' ' }),
    );
    assert.equal(await name(), null);
    console.log('PASS: site-identity / 設定案場名稱、尚未設定與沒有設定權限');
  } finally {
    await client.query('DELETE FROM scada_history_retention');
    await client.query('DELETE FROM scada_reliability_carryovers');
    await client.query(
      'DELETE FROM scada_reliability_bindings WHERE operating_point_id = ANY($1::uuid[])',
      [Object.values(points)],
    );
    await client.query(
      'DELETE FROM scada_point_samples WHERE point_id = ANY($1::uuid[])',
      [Object.values(points)],
    );
    await client.query(
      'DELETE FROM scada_equipment_points WHERE point_id = ANY($1::uuid[])',
      [Object.values(points)],
    );
    await client.query('DELETE FROM scada_equipment WHERE id = $1', [fan]);
    await client.query('DELETE FROM scada_points WHERE device_id = $1', [
      device.id,
    ]);
    await client.query('DELETE FROM scada_devices WHERE id = $1', [device.id]);
    await cleanup();
  }
}

export const scenario = {
  name: 'history-retention',
  order: 9540,
  run: verifyHistoryRetention,
};
