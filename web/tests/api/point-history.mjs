import assert from 'node:assert/strict';
import { energyContext, sleep } from './energy-context.mjs';
import { addConnection, addModule, closedPort } from './modbus-slave.mjs';

// 規格 point-history-query：可查詢的數值點位與保存的數值。
async function verifyPointHistory({ client, url, administrator }) {
  const {
    send,
    status,
    read,
    addEquipment,
    enableSubsystem,
    createUser,
    cleanup,
  } = await energyContext(client, url, administrator);
  const pageId = crypto.randomUUID();
  const equipment = [];
  const addPlaced = async (name, subsystemId) => {
    const id = crypto.randomUUID();
    await client.query('INSERT INTO site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)', [subsystemId, pageId]);
    await status(201, await send('POST', '/api/equipment', { id, name, subsystemId, pageId }));
    equipment.push(id);
    return id;
  };
  let connection;
  let moduleId;
  try {
    await enableSubsystem('hvac');
    await enableSubsystem('ventilation');
    await client.query('INSERT INTO site_pages (id, name, sort_order) VALUES ($1, \'point-history\', 0)', [pageId]);
    connection = await addConnection(client, await closedPort());
    const module = await addModule(
      client,
      connection,
      1,
      'PH-1',
      [0, 1, 2, 3, 4, 5],
    );
    moduleId = module.id;
    const point = Object.fromEntries(
      ['temperature', 'stopped', 'never', 'fan', 'wind', 'meter'].map(
        (name) => [name, crypto.randomUUID()],
      ),
    );
    const number = (name, index, history) => ({
      id: point[name],
      name,
      addressId: module.points[index],
      unit: '°C',
      history,
      decode: { mode: 'registers', format: 'uint16' },
    });
    const publish = async (equipment, points) =>
      status(
        200,
        await send('PUT', `/api/equipment/${equipment}/points`, {
          revision: 0,
          runPointId: null,
          cardRows: [],
          points,
        }),
      );
    const ahu = await addPlaced('PH 空調箱', 'hvac');
    await publish(ahu, [
      number('temperature', 0, { periodSec: 300 }),
      number('stopped', 1),
      number('never', 2),
      {
        id: point.fan,
        name: 'fan',
        addressId: module.points[3],
        decode: { mode: 'registerBit', bit: 0 },
      },
    ]);
    const fan = await addPlaced('PH 風機', 'ventilation');
    await publish(fan, [number('wind', 4, { changeBy: 0 })]);
    await publish(await addEquipment('PH 電表'), [number('meter', 5)]);

    // 停止採集後放入已知的紀錄
    const ids = Object.values(point);
    await client.query(
      'UPDATE scada_points SET enabled = false WHERE id = ANY($1)',
      [ids],
    );
    await sleep(1500);
    await client.query(
      'DELETE FROM scada_point_samples WHERE point_id = ANY($1)',
      [ids],
    );
    const sample = (id, at, value, quality = 'good', currentOnly = false) =>
      client.query(
        `INSERT INTO scada_point_samples (point_id, sampled_at, value, quality, current_only) VALUES ($1, $2, $3, $4, $5)`,
        [id, at, value, quality, currentOnly],
      );
    await sample(point.temperature, '2026-12-20T01:00:00.123456Z', 21);
    await sample(point.temperature, '2026-12-20T01:00:00.123457Z', 22);
    await sample(
      point.temperature,
      '2026-12-20T02:00:00Z',
      null,
      'communicationLost',
    );
    await sample(point.temperature, '2026-12-20T03:00:00Z', 23);
    await sample(point.temperature, '2026-12-20T04:00:00Z', 24, 'good', true);
    await sample(point.stopped, '2026-12-19T00:00:00Z', 7);
    await sample(point.never, '2026-12-20T00:00:00Z', 9, 'good', true);
    await sample(point.fan, '2026-12-20T00:00:00Z', 1);

    const recorded = async (cookie) =>
      (await read('/api/recorded-points', cookie)).filter((item) =>
        ids.includes(item.id),
      );
    const listed = await recorded();
    assert.deepEqual(
      listed.map((item) => [item.id, item.recording]).sort(),
      [
        [point.temperature, true],
        [point.stopped, false],
        [point.wind, true],
        [point.meter, true],
      ].sort(),
      '只列出記錄中或仍有歷史的數值點位',
    );
    assert.deepEqual(
      listed.find((item) => item.id === point.temperature),
      {
        id: point.temperature,
        name: 'temperature',
        unit: '°C',
        equipmentId: ahu,
        equipmentName: 'PH 空調箱',
        subsystemId: 'hvac',
        recording: true,
      },
    );

    const history = async (id, query = '') =>
      await read(`/api/points/${id}/history${query}`);
    const all = await history(point.temperature);
    assert.deepEqual(
      all.map((item) => item.value),
      [21, 22, null, 23],
      '不含只供目前值使用的讀值',
    );
    assert.equal(all[2].quality, 'communicationLost');
    // 每頁取最新的幾筆，以最舊一筆的時間接續，微秒之差也不遺漏或重複
    const pages = [];
    let before = '2026-12-21T00:00:00Z';
    for (;;) {
      const page = await history(
        point.temperature,
        `?from=2026-12-20T00:00:00Z&before=${encodeURIComponent(before)}&limit=1`,
      );
      if (page.length === 0) break;
      pages.push(page[0].value);
      before = page[0].sampledAt;
    }
    assert.deepEqual(pages, [23, null, 22, 21]);
    assert.deepEqual(
      (await history(point.temperature, '?before=2026-12-20T03:00:00Z')).map(
        (item) => item.value,
      ),
      [21, 22, null],
      '不含接續時間本身',
    );
    await status(
      400,
      await send(
        'GET',
        `/api/points/${point.temperature}/history?from=2026-12-21T00:00:00Z&before=2026-12-20T00:00:00Z`,
      ),
    );

    // 權限：只看得到可查看的子系統
    const viewer = await createUser('ph-viewer', [
      { id: 'ventilation', actions: ['view'] },
    ]);
    assert.deepEqual(
      (await recorded(viewer)).map((item) => item.id),
      [point.wind],
    );
    await status(
      403,
      await send(
        'GET',
        `/api/points/${point.temperature}/history`,
        undefined,
        viewer,
      ),
    );
    await status(401, await send('GET', '/api/recorded-points', undefined, ''));
    console.log(
      'PASS: 數值點位的歷史可依日期查詢並接續載入，只列出可查看且有保存的點位',
    );
  } finally {
    for (const id of equipment) await send('DELETE', `/api/equipment/${id}`);
    await client.query('DELETE FROM site_subsystem_pages WHERE page_id = $1', [pageId]).catch(() => {});
    await client.query('DELETE FROM site_pages WHERE id = $1', [pageId]).catch(() => {});
    await cleanup();
    if (moduleId) await send('DELETE', `/api/acquisition/modules/${moduleId}`);
    if (connection)
      await send('DELETE', `/api/acquisition/connections/${connection}`);
  }
}

export const scenario = {
  name: 'point-history',
  order: 407,
  run: verifyPointHistory,
};
