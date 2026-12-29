import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSubsystemGraphic } from './role-fixtures.mjs';

// OpenSpec add-alarm-jump-targets：設備與點位的警報跳轉目標、攝影機調整存在伺服器。
export async function verifyAlarmJumpTargets(client, url, administrator) {
  const send = (method, target, body) => fetch(url + target, {
    method, headers: { Cookie: administrator, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ok = async (response, status = 200) => {
    assert.equal(response.status, status, await response.clone().text());
    return response;
  };

  const own = await createSubsystemGraphic(client, 'hvac');
  const other = await createSubsystemGraphic(client, 'fire');
  const boardPage = randomUUID();
  await client.query(`INSERT INTO scada_site_pages (id, name, sort_order, kind) VALUES ($1, $2, 0, 'board')`,
    [boardPage, 'jump-board-' + boardPage.slice(0, 8)]);
  await client.query(`INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ('fire', $1)`, [boardPage]);
  const id = randomUUID();
  const point = randomUUID();
  try {
    const { rows: [address] } = await client.query(`
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', 'IO-JUMP', 'modbus') RETURNING id
      ), link AS (
        INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
        VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', 23, 500, 0) RETURNING id
      ), settings AS (
        INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id)
        SELECT device.id, link.id, 'tcp', 1 FROM device, link
      ), created AS (
        INSERT INTO scada_points (device_id, name, enabled) SELECT id, 'JUMP 1', false FROM device RETURNING id
      )
      INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, 'coil', 0 FROM created RETURNING point_id`);

    const ownPage = { kind: 'page', subsystemId: 'hvac', pageId: own.pageId };
    const elsewhere = { kind: 'page', subsystemId: 'fire', pageId: other.pageId };
    const board = { kind: 'page', subsystemId: 'fire', pageId: boardPage };
    const locate = { kind: 'locate', subsystemId: null, pageId: null };
    const base = { name: '跳轉測試泵浦', subsystemId: 'hvac', pageId: own.pageId };
    const read = async () => (await (await ok(await send('GET', '/api/equipment'))).json())
      .find((item) => item.id === id);
    const edit = async (changes, status = 200) => {
      const current = await read();
      return ok(await send('PUT', `/api/equipment/${id}`,
        { ...base, revision: current.revision, alarmTarget: current.alarmTarget,
          alarmCameras: current.alarmCameras, ...changes }), status);
    };

    await ok(await send('POST', '/api/equipment', { ...base, id, alarmTarget: locate }), 201);
    assert.deepEqual((await read()).alarmTarget, locate);
    const cameras = { include: ['cam-a'], exclude: ['cam-b'] };
    await edit({ alarmTarget: ownPage, alarmCameras: cameras });
    assert.deepEqual([(await read()).alarmTarget, (await read()).alarmCameras], [ownPage, cameras]);
    console.log('PASS: alarm-jump-targets / equipment target and cameras are saved and read back');

    for (const target of [elsewhere, board, { kind: 'page', subsystemId: 'hvac', pageId: randomUUID() },
      { kind: 'elsewhere' }]) {
      const response = await edit({ alarmTarget: target }, 400);
      assert.ok((await response.text()).includes('alarmTarget'));
    }
    await edit({ alarmCameras: { include: ['cam-a'], exclude: ['cam-a'] } }, 400);
    assert.deepEqual((await read()).alarmTarget, ownPage);
    console.log('PASS: alarm-jump-targets / a page where the equipment does not appear is rejected');

    await ok(await send('PUT', `/api/equipment/${id}/placements`,
      { placements: [{ subsystemId: 'fire', pageId: other.pageId }] }));
    await edit({ alarmTarget: elsewhere });
    await ok(await send('PUT', `/api/equipment/${id}/placements`, { placements: [] }));
    await edit({});
    assert.deepEqual((await read()).alarmTarget, elsewhere);
    console.log('PASS: alarm-jump-targets / a target that stopped appearing does not block other edits');

    await ok(await send('PUT', `/api/subsystem-graphics/fire/pages/${boardPage}/board`,
      { version: 0, sections: [{ id: 's', title: '總表', items: [{ kind: 'equipment', id }] }] }));
    await edit({ alarmTarget: board });
    assert.deepEqual((await read()).alarmTarget, board);
    console.log('PASS: alarm-jump-targets / a point board showing the equipment can be the target');

    const card = (alarmTarget) => ({ id: point, name: '故障', addressId: address.point_id,
      decode: { mode: 'direct' }, alarm: { enabled: true, condition: 'on', text: '故障', level: 1 }, alarmTarget });
    const publish = async (alarmTarget, status = 200) => ok(await send('PUT', `/api/equipment/${id}/points`,
      { revision: (await read()).revision, runPointId: null, cardRows: [], points: [card(alarmTarget)] }), status);
    const stored = async () => (await (await ok(await send('GET', `/api/equipment/${id}/points`))).json())
      .points[0].alarmTarget;
    await publish(locate);
    assert.deepEqual(await stored(), locate);
    await publish(elsewhere, 400);
    assert.deepEqual(await stored(), locate);
    await publish(board);
    assert.deepEqual(await stored(), board);
    console.log('PASS: alarm-jump-targets / point target is saved, read back and validated');

    const snapshot = await (await ok(await send('GET', `/api/screens/${own.screen}/snapshot`))).json();
    const shown = snapshot.equipment.find((item) => item.id === id);
    assert.deepEqual([shown.alarmTarget, shown.alarmCameras, shown.points[0].alarmTarget], [board, cameras, board]);
    console.log('PASS: alarm-jump-targets / monitoring screens receive the targets');

    await publish(null);
    await edit({ alarmTarget: null, alarmCameras: null });
    assert.deepEqual([(await read()).alarmTarget, (await read()).alarmCameras, await stored()],
      [undefined, undefined, undefined]);
    console.log('PASS: alarm-jump-targets / targets can be cleared');
  } finally {
    await send('DELETE', '/api/equipment/' + id);
    await client.query('DELETE FROM scada_graphic_pages WHERE page_id = $1', [boardPage]);
    await client.query('DELETE FROM scada_site_subsystem_pages WHERE page_id = $1', [boardPage]);
    await client.query('DELETE FROM scada_site_pages WHERE id = $1', [boardPage]);
    await other.remove();
    await own.remove();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'alarm-jump-targets',
  order: 386,
  run: async ({ url, administrator, client }) => {
    await verifyAlarmJumpTargets(client, url, administrator);
  },
};
