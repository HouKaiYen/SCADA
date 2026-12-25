import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { energyContext, sleep } from './energy-context.mjs';

const id = {
  sensor: 'a7c00000-0000-4000-8000-000000000011',
  fan: 'a7c00000-0000-4000-8000-000000000012',
};

// 規格 control-conflict-records：短時間內被不同來源改成不同值的控制與原因。
async function verifyControlConflicts({ client, url, administrator }) {
  const { send, status, ok, read, createUser, enableSubsystem, cleanup } =
    await energyContext(client, url, administrator);
  const conflicts = (query = '', cookie) =>
    read('/api/control-conflicts' + query, cookie);
  const until = async (check, label) => {
    // 完整套件中採集一輪可能需要數秒
    for (let attempt = 0; attempt < 300; attempt++) {
      const result = await check();
      if (result) return result;
      await sleep(100);
    }
    return assert.fail('逾時：' + label);
  };
  const {
    rows: [device],
  } =
    await client.query(`INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('hvac', '控制衝突模擬', 'simulation') RETURNING id`);
  for (const [name, point] of Object.entries(id)) {
    await client.query(
      'INSERT INTO scada_points (id, device_id, name, enabled) VALUES ($1, $2, $3, true)',
      [point, device.id, name === 'fan' ? '啟停' : '火警'],
    );
    await client.query(
      'INSERT INTO scada_point_bindings (point_id, address) VALUES ($1, $2)',
      [point, 'conflict-' + name],
    );
  }
  const equipment = randomUUID();
  await client.query(
    "INSERT INTO scada_equipment (id, name, subsystem_id, revision) VALUES ($1, 'AHU-衝突', 'hvac', 0)",
    [equipment],
  );
  await client.query(
    `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
    VALUES ($1, $2, 0, '關', '開', '')`,
    [id.fan, equipment],
  );
  const rule = randomUUID();
  const path = '/api/control/interlocks/' + rule;

  try {
    await enableSubsystem('hvac');
    await enableSubsystem('lighting');
    const set = (value) =>
      send('PUT', '/api/simulator/conflict-sensor', { value });
    await status(204, await set(0));
    const node = (nodeId, config) => ({ id: nodeId, config, x: 0, y: 0 });
    await status(
      200,
      await send('PUT', path + '/draft', {
        revision: 0,
        definition: {
          name: '火警停空調',
          nodes: [
            node('p', { kind: 'point', pointId: id.sensor }),
            node('on', { kind: 'compare', op: 'eq', value: 1 }),
            node('fan', {
              kind: 'action',
              pointId: id.fan,
              arming: false,
              onTrue: 0,
              onFalse: 1,
            }),
          ],
          edges: [
            { from: 'p', to: 'on' },
            { from: 'on', to: 'fan' },
          ],
        },
      }),
    );
    await status(201, await send('POST', path + '/revisions?revision=1'));
    await status(
      200,
      await send('PATCH', path + '?revision=2', { enabled: true }),
    );
    await until(
      async () =>
        (await (await send('GET', path)).json()).state?.results?.on === false,
      '連動起始狀態',
    );

    // 手動啟動後，連動成立並停止；解除時由同一規則改回，不是衝突
    const manual = await send('POST', `/api/points/${id.fan}/commands`, {
      value: 1,
    });
    assert.ok(manual.ok, await manual.clone().text());
    await status(204, await set(1));
    const mine = `?equipment=${equipment}`;
    const [found] = await until(async () => {
      const { items } = await conflicts(mine);
      return items.length > 0 && items;
    }, '手動後被連動改掉');
    const { first, second } = found;
    assert.deepEqual(
      [found.target, found.equipmentId, found.subsystemId, found.final],
      ['AHU-衝突－啟停', equipment, 'hvac', true],
    );
    assert.deepEqual(
      [first.source, first.value, first.valueText, first.when],
      ['manual', 1, '開', null],
    );
    assert.ok(first.name);
    assert.deepEqual(
      [second.source, second.name, second.value, second.valueText, second.when],
      ['rule', '火警停空調', 0, '關', '成立時'],
    );
    console.log('PASS: control-conflict-records / 手動後被連動改掉');

    await status(204, await set(0));
    await until(
      async () => !(await conflicts(mine)).items[0].final,
      '解除時改回',
    );
    assert.equal(
      (await conflicts(mine)).items.length,
      1,
      '同一規則成立與解除不算衝突',
    );
    // 操作紀錄的內容不因記下時機而改變
    const log = await read(`/api/operation-log${mine}`);
    assert.ok(
      log.items
        .filter((item) => item.action === 'control')
        .every((item) => item.detail === null),
    );

    // 舊紀錄：同一排程的開與關不列出；相隔 30 分鐘只在 1 小時內列出
    const audit = async (rows) => {
      let next = null;
      for (const [ago, source, name, value] of rows.toReversed()) {
        const row = randomUUID();
        await client.query(
          `INSERT INTO scada_equipment_control_audit
          ("Id", "PointId", "Actor", "Source", "Value", "AcceptedAt", "Outcome", "SourceName", "TargetKind", "OverriddenById")
          VALUES ($1, $2, $3, $4, $5, now() - $6::interval, 'written', $3, 'control', $7)`,
          [row, id.fan, name, source, value, ago, next],
        );
        next = row;
      }
    };
    await audit([
      ['2 days', 'Schedule', '走廊照明', 1],
      ['47 hours 55 minutes', 'Schedule', '走廊照明', 0],
    ]);
    assert.equal((await conflicts(mine)).items.length, 1);
    console.log('PASS: control-conflict-records / 正常的排程開關');

    await audit([
      ['3 days', 'Manual', '王小明', 1],
      ['71 hours 30 minutes', 'Schedule', '下班關燈', 0],
    ]);
    assert.equal((await conflicts(mine)).items.length, 1);
    const wide = (await conflicts(mine + '&withinSeconds=3600')).items;
    assert.deepEqual(
      wide.map((item) => [item.first.name, item.second.name]).at(-1),
      ['王小明', '下班關燈'],
    );
    assert.equal(wide.length, 2);
    console.log('PASS: control-conflict-records / 選擇較長的相隔時間');

    // 分頁、日期與輸入檢查
    const head = await conflicts(mine + '&withinSeconds=3600&limit=1');
    assert.deepEqual([head.items.length, typeof head.next], [1, 'string']);
    const tail = await conflicts(
      `${mine}&withinSeconds=3600&limit=1&before=${head.next}`,
    );
    assert.deepEqual(
      [tail.items[0].second.name, tail.next],
      ['下班關燈', null],
    );
    const yesterday = new Date(Date.now() - 86400000).toISOString();
    assert.equal(
      (await conflicts(`${mine}&withinSeconds=3600&to=${yesterday}`)).items
        .length,
      1,
    );
    assert.equal(
      (await conflicts(`${mine}&withinSeconds=3600&from=${yesterday}`)).items
        .length,
      1,
    );
    assert.equal(
      (await conflicts('?subsystem=lighting')).items.some(
        (item) => item.equipmentId === equipment,
      ),
      false,
    );
    assert.equal(
      (await conflicts(`?equipment=${randomUUID()}`)).items.length,
      0,
    );
    for (const query of [
      '?withinSeconds=0',
      '?withinSeconds=3601',
      '?limit=0',
      '?before=x',
    ])
      await status(400, await send('GET', '/api/control-conflicts' + query));
    console.log('PASS: control-conflict-records / 篩選設備');

    const lighting = await createUser('conflict-lighting', [
      { id: 'lighting', actions: ['view'] },
    ]);
    assert.equal((await conflicts(mine, lighting)).items.length, 0);
    const hvac = await createUser('conflict-hvac', [
      { id: 'hvac', actions: ['view'] },
    ]);
    assert.equal((await conflicts(mine, hvac)).items.length, 1);
    await status(
      401,
      await send('GET', '/api/control-conflicts', undefined, null),
    );
    console.log('PASS: control-conflict-records / 無權查看的設備');
  } finally {
    const current = await (await send('GET', path)).json().catch(() => null);
    if (current?.revision)
      await send('DELETE', `${path}?revision=${current.revision}`);
    await client.query(
      'DELETE FROM scada_equipment_control_audit WHERE "PointId" = ANY($1::uuid[])',
      [[...Object.values(id), rule]],
    );
    await client.query(
      'DELETE FROM scada_equipment_points WHERE point_id = $1',
      [id.fan],
    );
    await client.query('DELETE FROM scada_equipment WHERE id = $1', [
      equipment,
    ]);
    await client.query(
      'DELETE FROM scada_point_samples WHERE point_id = ANY($1::uuid[])',
      [Object.values(id)],
    );
    await client.query(
      'DELETE FROM scada_point_bindings WHERE point_id = ANY($1::uuid[])',
      [Object.values(id)],
    );
    await client.query('DELETE FROM scada_points WHERE device_id = $1', [
      device.id,
    ]);
    await client.query('DELETE FROM scada_devices WHERE id = $1', [device.id]);
    await cleanup();
  }
}

export const scenario = {
  name: 'control-conflicts',
  order: 9550,
  settings: { [`EquipmentControl__Points__${id.fan}__Writable`]: 'true' },
  run: verifyControlConflicts,
};
