import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { addConnection, addModule, startSlave, waitFor } from './modbus-slave.mjs';
import { openSocket } from './page-subscriptions.mjs';
import { insertAlarmRule, insertDecodedPoint } from './point-fixtures.mjs';
import { roleBody } from './role-fixtures.mjs';

/**
 * 規格「畫面訂閱」：子系統頁面 page:{子系統}:{頁面} 只推送該頁設備且有權查看的點位變化、
 * 未授權訂閱被拒、切換畫面取代前一個訂閱、畫面內容變更時通知重新讀取快照。
 * 點位總表與能源電表頁的情境等 add-point-board-pages、能源表設備的後端完成後補上。
 */
export async function verifyRealtimeScreens(
  database,
  url,
  administrator,
  { pointId: sourceId },
) {
  const api = (path, cookie = administrator, method = 'GET', body) =>
    fetch(url + path, {
      method,
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  // 沿用子系統頁面訂閱情境交回的模擬點位
  const {
    rows: [{ address }],
  } = await database.query(
    'SELECT address FROM scada_point_bindings WHERE point_id = $1',
    [sourceId],
  );
  const change = async (value) => {
    assert.equal(
      (await api('/api/simulator/' + address, administrator, 'PUT', { value }))
        .status,
      204,
    );
  };

  const subsystem = 'ventilation';
  const {
    rows: [previous],
  } = await database.query(
    'SELECT enabled FROM scada_site_subsystems WHERE id = $1',
    [subsystem],
  );
  await database.query(
    `INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
     ON CONFLICT (id) DO UPDATE SET enabled = true`,
    [subsystem],
  );
  const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
  for (const page of [a, b]) {
    await database.query(
      'INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, $2, 0)',
      [page, 'screen-' + page.slice(0, 8)],
    );
    await database.query(
      'INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)',
      [subsystem, page],
    );
  }
  const board = crypto.randomUUID();
  await database.query(
    "INSERT INTO scada_site_pages (id, name, sort_order, kind) VALUES ($1, $2, 0, 'board')",
    [board, 'screen-' + board.slice(0, 8)],
  );
  await database.query(
    'INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)',
    [subsystem, board],
  );
  const equipment = crypto.randomUUID();
  assert.equal(
    (
      await api('/api/equipment', administrator, 'POST', {
        id: equipment,
        name: 'EF-screen',
        subsystemId: subsystem,
        pageId: a,
      })
    ).status,
    201,
  );
  // 同一台設備的兩個點位，都由模擬點位直接換算；沒有解碼設定的點位不會出現在快照
  const [pointId, other] = [crypto.randomUUID(), crypto.randomUUID()];
  for (const [order, id] of [pointId, other].entries()) {
    await insertDecodedPoint(database, {
      id,
      name: 'EF-' + order,
      source: sourceId,
      rule: { mode: 'registers', format: 'uInt16' },
    });
    await database.query(
      `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
       VALUES ($1, $2, $3, '', '', '')`,
      [id, equipment, order],
    );
  }

  const saveRole = async (subsystems) => {
    assert.equal(
      (
        await api(
          '/api/roles/graphic-test',
          administrator,
          'PUT',
          roleBody('Graphics test', { subsystems }),
        )
      ).status,
      200,
    );
  };
  await saveRole([{ id: subsystem, actions: ['view'] }]);
  const login = await api('/api/sessions', '', 'POST', {
    username: 'graphics-user',
    password: 'GraphicViewer2026!',
  });
  assert.equal(login.status, 204);
  const viewer = login.headers.get('set-cookie').split(';')[0];

  const screenA = `page:${subsystem}:${a}`;
  const screenB = `page:${subsystem}:${b}`;
  const update = 'ScreenPointSamplesChanged';
  const received = (client, value) =>
    client.messages.some(
      (frame) =>
        frame.target === update &&
        frame.arguments[0].changes.some((item) => item.value === value),
    );
  const expect = async (client, screen, value, points = [pointId, other]) => {
    const frame = await client.wait(
      (item) =>
        item.target === update &&
        item.arguments[0].changes.some((sample) => sample.value === value),
    );
    assert.equal(frame.arguments[0].screen, screen);
    assert.deepEqual(
      frame.arguments[0].changes.map((sample) => sample.pointId).sort(),
      points.toSorted(),
    );
  };
  const sockets = [];
  const connect = async (cookie) => {
    const client = await openSocket(url, cookie);
    sockets.push(client);
    return client;
  };
  try {
    const operator = await connect(viewer);
    const engineer = await connect(administrator);
    const unsubscribed = await connect(administrator);
    assert.ok(
      (await operator.call('SubscribeScreen', 'page:hvac:' + a)).error,
      '頁面不屬於可查看的子系統',
    );
    assert.ok(
      (
        await operator.call(
          'SubscribeScreen',
          'page:' + subsystem + ':' + crypto.randomUUID(),
        )
      ).error,
    );
    assert.ok(
      (await operator.call('SubscribeScreen', 'overview-unknown')).error,
    );
    assert.equal(
      (await operator.call('SubscribeScreen', screenA)).error,
      undefined,
    );
    assert.equal(
      (await engineer.call('SubscribeScreen', screenB)).error,
      undefined,
    );

    await change(91);
    await expect(operator, screenA, 91);
    await delay(250);
    assert.equal(received(engineer, 91), false, '其他畫面的點位不推送');
    assert.equal(received(unsubscribed, 91), false, '未訂閱的連線不推送點位');
    assert.equal(
      operator.messages.some((frame) => frame.target === 'PointSamplesChanged'),
      false,
    );
    assert.equal(
      unsubscribed.messages.some((frame) => frame.target === 'PointSamplesChanged'),
      false,
    );
    console.log(
      'PASS: realtime-screens / page screen pushes only its own points; unauthorized subscriptions denied',
    );

    // 切換畫面：改訂 B 後不再收到 A
    assert.equal(
      (await operator.call('SubscribeScreen', screenB)).error,
      undefined,
    );
    await change(92);
    await delay(250);
    assert.equal(received(operator, 92), false);
    assert.equal(
      unsubscribed.messages.some((frame) => frame.target === 'PointSamplesChanged'),
      false,
    );
    assert.equal(
      (await operator.call('SubscribeScreen', screenA)).error,
      undefined,
    );
    await change(93);
    await expect(operator, screenA, 93);
    console.log(
      'PASS: realtime-screens / switching screens replaces the previous subscription',
    );

    // 畫面內容變更：設備搬到 B，兩個畫面都要重新讀取快照，之後讀值推送到 B
    operator.messages.length = 0;
    engineer.messages.length = 0;
    const current = await (
      await api('/api/equipment?subsystem=' + subsystem + '&page=' + a)
    ).json();
    const item = current.find((row) => row.id === equipment);
    assert.equal(
      (
        await api('/api/equipment/' + equipment, administrator, 'PUT', {
          revision: item.revision,
          name: item.name,
          subsystemId: subsystem,
          pageId: b,
          icon: null,
          showBesidePlan: false,
        })
      ).status,
      200,
    );
    for (const [client, screen] of [
      [operator, screenA],
      [engineer, screenB],
    ]) {
      const frame = await client.wait(
        (entry) => entry.target === 'ScreenSnapshotRequired',
      );
      assert.deepEqual(frame.arguments, [{ screen }]);
    }
    await change(94);
    await expect(engineer, screenB, 94);
    await delay(250);
    assert.equal(received(operator, 94), false);
    console.log(
      'PASS: realtime-screens / content change requests a snapshot and follows the new content',
    );

    // 另外放到 A：A 與所在頁面 B 都收到讀值；單一點位只帶出該點位
    const place = async (path, pageIds) => {
      operator.messages.length = 0;
      const response = await api(path + '/placements', administrator, 'PUT', {
        placements: pageIds.map((pageId) => ({
          subsystemId: subsystem,
          pageId,
        })),
      });
      assert.equal(response.status, 200, await response.text());
      await operator.wait((entry) => entry.target === 'ScreenSnapshotRequired');
    };
    const snapshot = async (screen) =>
      (await api('/api/screens/' + screen + '/snapshot')).json();
    const path = '/api/equipment/' + equipment;
    await place(path, [a]);
    const placed = await snapshot(screenA);
    assert.deepEqual(
      [
        placed.equipment.map((entry) => [entry.id, entry.points.length]),
        placed.placedEquipmentIds,
        placed.placedPointIds,
      ],
      [[[equipment, 2]], [equipment], []],
    );
    await change(96);
    await expect(operator, screenA, 96);
    await expect(engineer, screenB, 96);
    await place(path, []);
    assert.deepEqual((await snapshot(screenA)).equipment, []);
    await place(path + '/points/' + pointId, [a]);
    const single = await snapshot(screenA);
    assert.deepEqual(
      [
        single.equipment.map((entry) => entry.points.map((point) => point.id)),
        single.placedEquipmentIds,
        single.placedPointIds,
      ],
      [[[pointId]], [], [pointId]],
    );
    assert.deepEqual(
      single.samples.map((sample) => sample.pointId),
      [pointId],
    );
    await change(97);
    await expect(operator, screenA, 97, [pointId]);
    await place(path + '/points/' + pointId, []);
    console.log(
      'PASS: realtime-screens / equipment and points placed on other pages are shown and pushed there',
    );

    // 點位總表：內容取自分區的格子
    const screenBoard = `page:${subsystem}:${board}`;
    assert.deepEqual((await snapshot(screenBoard)).equipment, []);
    assert.equal(
      (await operator.call('SubscribeScreen', screenBoard)).error,
      undefined,
    );
    operator.messages.length = 0;
    const saved = await api(
      `/api/subsystem-graphics/${subsystem}/pages/${board}/board`,
      administrator,
      'PUT',
      {
        version: 0,
        sections: [
          {
            id: 's',
            title: '',
            items: [
              { kind: 'point', id: pointId },
              { kind: 'group', id: 'g' },
            ],
          },
        ],
      },
    );
    assert.equal(saved.status, 200, await saved.text());
    await operator.wait((entry) => entry.target === 'ScreenSnapshotRequired');
    assert.deepEqual(
      (await snapshot(screenBoard)).equipment.map((entry) =>
        entry.points.map((point) => point.id),
      ),
      [[pointId]],
    );
    await change(98);
    await expect(operator, screenBoard, 98, [pointId]);
    console.log(
      'PASS: realtime-screens / point board shows and receives its items',
    );

    // 警報群組格子：成員點位不在其他格子裡也要帶出並推送；群組成員改變後要求重新讀取快照
    const groups = await (await api('/api/alarm-groups', administrator)).json();
    const group = {
      id: crypto.randomUUID(),
      name: 'screen-group',
      level: '重大',
      pageId: null,
      category: '火警',
      icon: null,
      members: [{ pointId: other, code: null }],
    };
    const saveGroups = (version, groups) =>
      api('/api/alarm-groups', administrator, 'PUT', {
        revision: version,
        groups,
      });
    assert.equal(
      (await saveGroups(groups.revision, [...groups.groups, group])).status,
      200,
    );
    const boardGroups = await api(
      `/api/subsystem-graphics/${subsystem}/pages/${board}/board`,
      administrator,
      'PUT',
      {
        version: 1,
        sections: [
          {
            id: 's',
            title: '',
            items: [
              { kind: 'point', id: pointId },
              { kind: 'group', id: group.id },
            ],
          },
        ],
      },
    );
    assert.equal(boardGroups.status, 200, await boardGroups.text());
    assert.deepEqual(
      (await snapshot(screenBoard)).equipment.map((entry) =>
        entry.points.map((point) => point.id).sort(),
      ),
      [[pointId, other].sort()],
    );
    await change(99);
    await expect(operator, screenBoard, 99);
    operator.messages.length = 0;
    assert.equal(
      (await saveGroups(groups.revision + 1, groups.groups)).status,
      200,
    );
    await operator.wait((entry) => entry.target === 'ScreenSnapshotRequired');
    assert.deepEqual(
      (await snapshot(screenBoard)).equipment.map((entry) =>
        entry.points.map((point) => point.id),
      ),
      [[pointId]],
    );
    console.log(
      'PASS: realtime-screens / point board includes alarm group members',
    );

    // 總表放了其他子系統的點位：兩個子系統都能查看的操作員收得到
    const foreign = {
      equipment: crypto.randomUUID(),
      point: crypto.randomUUID(),
    };
    const foreignSubsystem = 'water';
    const {
      rows: [foreignBefore],
    } = await database.query(
      'SELECT enabled FROM scada_site_subsystems WHERE id = $1',
      [foreignSubsystem],
    );
    await database.query(
      `INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
       ON CONFLICT (id) DO UPDATE SET enabled = true`,
      [foreignSubsystem],
    );
    try {
      await database.query(
        'INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)',
        [foreignSubsystem, a],
      );
      assert.equal(
        (
          await api('/api/equipment', administrator, 'POST', {
            id: foreign.equipment,
            name: 'P-screen',
            subsystemId: foreignSubsystem,
            pageId: a,
          })
        ).status,
        201,
      );
      await insertDecodedPoint(database, {
        id: foreign.point,
        name: 'P-0',
        source: sourceId,
        rule: { mode: 'registers', format: 'uInt16' },
      });
      await database.query(
        `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
         VALUES ($1, $2, 0, '', '', '')`,
        [foreign.point, foreign.equipment],
      );
      await saveRole([
        { id: subsystem, actions: ['view'] },
        { id: foreignSubsystem, actions: ['view'] },
      ]);
      assert.equal(
        (await operator.call('SubscribeScreen', screenBoard)).error,
        undefined,
      );
      operator.messages.length = 0;
      const crossed = await api(
        `/api/subsystem-graphics/${subsystem}/pages/${board}/board`,
        administrator,
        'PUT',
        {
          version: 2,
          sections: [
            {
              id: 's',
              title: '',
              items: [
                { kind: 'point', id: pointId },
                { kind: 'point', id: foreign.point },
              ],
            },
          ],
        },
      );
      assert.equal(crossed.status, 200, await crossed.text());
      await operator.wait((entry) => entry.target === 'ScreenSnapshotRequired');
      assert.deepEqual(
        (await snapshot(screenBoard)).samples
          .map((sample) => sample.pointId)
          .sort(),
        [pointId, foreign.point].sort(),
      );
      // 新點位要先以自己的設定讀過一次，之後才會與來源同時更新
      await waitFor(
        async () =>
          (
            await database.query(
              'SELECT 1 FROM scada_point_samples WHERE point_id = $1',
              [foreign.point],
            )
          ).rowCount > 0,
        '新點位的第一筆讀值',
      );
      await change(89);
      await expect(operator, screenBoard, 89, [pointId, foreign.point]);
      console.log(
        'PASS: realtime-screens / point board pushes points of other subsystems',
      );

      // 只能查看總表所屬子系統的操作員：總表上的內容照樣看得到，但不能開啟另一個子系統的頁面
      await saveRole([{ id: subsystem, actions: ['view'] }]);
      assert.equal(
        (await operator.call('SubscribeScreen', screenBoard)).error,
        undefined,
      );
      operator.messages.length = 0;
      const seen = await api(`/api/screens/${screenBoard}/snapshot`, viewer);
      assert.equal(seen.status, 200, await seen.clone().text());
      assert.deepEqual(
        (await seen.json()).samples.map((sample) => sample.pointId).sort(),
        [pointId, foreign.point].sort(),
      );
      await change(90);
      await expect(operator, screenBoard, 90, [pointId, foreign.point]);
      assert.equal(
        (
          await api(
            `/api/screens/page:${foreignSubsystem}:${a}/snapshot`,
            viewer,
          )
        ).status,
        403,
      );
      console.log(
        'PASS: realtime-screens / viewers of a point board receive all of its points',
      );
    } finally {
      await saveRole([{ id: subsystem, actions: ['view'] }]);
      await database.query(
        'DELETE FROM scada_equipment_points WHERE equipment_id = $1',
        [foreign.equipment],
      );
      await database.query('DELETE FROM scada_equipment WHERE id = $1', [
        foreign.equipment,
      ]);
      await database.query(
        'DELETE FROM scada_site_subsystem_pages WHERE subsystem_id = $1 AND page_id = $2',
        [foreignSubsystem, a],
      );
      if (foreignBefore) {
        await database.query(
          'UPDATE scada_site_subsystems SET enabled = $2 WHERE id = $1',
          [foreignSubsystem, foreignBefore.enabled],
        );
      } else
        await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [
          foreignSubsystem,
        ]);
    }

    // 撤權：不再推送，重新訂閱被拒
    assert.equal(
      (await operator.call('SubscribeScreen', screenB)).error,
      undefined,
    );
    await saveRole([]);
    await change(95);
    await expect(engineer, screenB, 95);
    await delay(250);
    assert.equal(received(operator, 95), false);
    assert.ok((await operator.call('SubscribeScreen', screenB)).error);
    console.log(
      'PASS: realtime-screens / revoked subsystem stops pushes and denies subscription',
    );
  } finally {
    for (const client of sockets) client.close();
    await saveRole([{ id: subsystem, actions: ['view'] }]);
    await database.query(
      'DELETE FROM scada_equipment_points WHERE equipment_id = $1',
      [equipment],
    );
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [
      equipment,
    ]);
    await database.query(
      'DELETE FROM scada_site_subsystem_pages WHERE page_id = ANY($1)',
      [[a, b, board]],
    );
    await database.query('DELETE FROM scada_site_pages WHERE id = ANY($1)', [
      [a, b, board],
    ]);
    if (previous)
      await database.query(
        'UPDATE scada_site_subsystems SET enabled = $2 WHERE id = $1',
        [subsystem, previous.enabled],
      );
    else
      await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [
        subsystem,
      ]);
  }
}

/**
 * 規格「監控總覽狀態彙總」：overview 畫面推送各子系統的未確認警報數與離線設備數，只含可查看的子系統，
 * 數字沒有改變時不推送。需量卸載的目前需量後端尚無來源，loadShedding 為 null。
 */
export async function verifyOverview(database, url, administrator) {
  const api = (path, cookie = administrator, method = 'GET', body) =>
    fetch(url + path, {
      method,
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const subsystems = ['ventilation', 'lighting'];
  const { rows: previous } = await database.query(
    'SELECT id, enabled FROM scada_site_subsystems WHERE id = ANY($1)',
    [subsystems],
  );
  for (const id of subsystems) {
    await database.query(
      `INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
       ON CONFLICT (id) DO UPDATE SET enabled = true`,
      [id],
    );
  }
  const page = crypto.randomUUID();
  await database.query(
    'INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, $2, 0)',
    [page, 'overview-page'],
  );
  await database.query(
    'INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)',
    ['lighting', page],
  );
  const equipment = crypto.randomUUID();
  assert.equal(
    (
      await api('/api/equipment', administrator, 'POST', {
        id: equipment,
        name: 'LP-overview',
        subsystemId: 'lighting',
        pageId: page,
      })
    ).status,
    201,
  );
  const {
    rows: [device],
  } = await database.query(`
    INSERT INTO scada_devices (category_code, name, protocol)
    VALUES ('lighting', 'Simulated overview panel', 'simulation') RETURNING id`);
  const address = crypto.randomUUID();
  const {
    rows: [point],
  } = await database.query(
    `
    WITH new_point AS (
      INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, 'overview-fault', true) RETURNING id
    )
    INSERT INTO scada_point_bindings (point_id, address)
    SELECT id, $2 FROM new_point RETURNING point_id`,
    [device.id, address],
  );
  await database.query(
    `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
     VALUES ($1, $2, 0, '', '', '')`,
    [point.point_id, equipment],
  );
  const set = async (value) =>
    assert.equal(
      (await api('/api/simulator/' + address, administrator, 'PUT', { value }))
        .status,
      204,
    );
  await set(0);
  const rule = await insertAlarmRule(database, {
    name: '總覽照明故障',
    category: 'lighting',
    sources: [{ pointId: point.point_id, activeValue: 1 }],
  });

  const saveRole = async (ids) =>
    assert.equal(
      (
        await api(
          '/api/roles/graphic-test',
          administrator,
          'PUT',
          roleBody('Graphics test', {
            subsystems: ids.map((id) => ({ id, actions: ['view'] })),
          }),
        )
      ).status,
      200,
    );
  await saveRole(['lighting']);
  const login = await api('/api/sessions', '', 'POST', {
    username: 'graphics-user',
    password: 'GraphicViewer2026!',
  });
  assert.equal(login.status, 204);
  const viewer = login.headers.get('set-cookie').split(';')[0];
  // 第一筆讀值要先正常，基準值才不會把尚未寫入模擬值的瞬間算成離線
  for (let attempt = 0; ; attempt++) {
    const latest = await api('/api/points/' + point.point_id + '/latest');
    if (latest.status === 200 && (await latest.json()).quality === 'good')
      break;
    assert.ok(attempt < 100, '總覽測試點位沒有讀值');
    await delay(100);
  }
  const snapshot = async (cookie) => {
    const response = await api('/api/screens/overview/snapshot', cookie);
    assert.equal(response.status, 200);
    return response.json();
  };
  const of = (summary, id) => summary.subsystems.find((item) => item.id === id);
  const sockets = [];
  const connect = async (cookie) => {
    const client = await openSocket(url, cookie);
    sockets.push(client);
    return client;
  };
  const next = async (client, predicate) =>
    (
      await client.wait(
        (frame) =>
          frame.target === 'OverviewChanged' && predicate(frame.arguments[0]),
      )
    ).arguments[0];
  try {
    assert.equal(
      (await fetch(url + '/api/screens/overview/snapshot')).status,
      401,
    );
    const baseline = await snapshot(viewer);
    assert.equal(baseline.loadShedding, null);
    assert.deepEqual(
      baseline.subsystems.map((item) => item.id),
      ['lighting'],
      '只含可查看的子系統',
    );
    const { unacknowledged, activeAlarms, offlineEquipment, state } = of(
      baseline,
      'lighting',
    );
    const everything = await snapshot(administrator);
    assert.ok(of(everything, 'ventilation'));
    const others = (summary) =>
      summary.subsystems.filter((item) => item.id !== 'lighting');

    const operator = await connect(viewer);
    const engineer = await connect(administrator);
    assert.equal(
      (await operator.call('SubscribeScreen', 'overview')).error,
      undefined,
    );
    assert.equal(
      (await engineer.call('SubscribeScreen', 'overview')).error,
      undefined,
    );
    assert.deepEqual(
      await next(operator, () => true),
      baseline,
      '訂閱後先送目前的彙總',
    );
    await next(engineer, () => true);

    // 設定需量來源後才有卸載彙總；需能源管理的查看權
    await database.query(
      `INSERT INTO scada_demand_shedding_settings (id, revision, enabled, stage_count,
      source_equipment_id, needs_review) VALUES (1, 1, false, 2, $1, false)`,
      [equipment],
    );
    try {
      const demand = await next(engineer, (item) => item.loadShedding !== null);
      assert.deepEqual(demand.loadShedding, { demandKw: null, stage: 0 });
      assert.equal(
        (await snapshot(viewer)).loadShedding,
        null,
        '沒有能源管理查看權',
      );
    } finally {
      await database.query('DELETE FROM scada_demand_shedding_settings');
    }

    // 沒有設備點位的子系統不顯示正常；從未讀到的點位（沒有通訊位址）使狀態不明
    const {
      rows: [{ id: empty }],
    } =
      await database.query(`SELECT id FROM scada_site_subsystems s WHERE enabled AND NOT EXISTS (
      SELECT 1 FROM scada_equipment e JOIN scada_equipment_points p ON p.equipment_id = e.id WHERE e.subsystem_id = s.id)
      AND NOT EXISTS (SELECT 1 FROM scada_alarm_events a WHERE coalesce(a.subsystem_id, a.rule_category) = s.id) LIMIT 1`);
    assert.equal(of(await snapshot(administrator), empty).state, 'unmonitored');
    const unread = of(baseline, 'lighting').unreadEquipment;
    const {
      rows: [silent],
    } = await database.query(
      "INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, 'overview-silent', true) RETURNING id",
      [device.id],
    );
    try {
      await database.query(
        `INSERT INTO scada_equipment_points (point_id, equipment_id, display_order, off_text, on_text, unit)
        VALUES ($1, $2, 1, '', '', '')`,
        [silent.id, equipment],
      );
      const unknown = await next(
        operator,
        (item) => of(item, 'lighting').unreadEquipment === unread + 1,
      );
      if (state === 'normal')
        assert.equal(of(unknown, 'lighting').state, 'unknown');
    } finally {
      await database.query(
        'DELETE FROM scada_equipment_points WHERE point_id = $1',
        [silent.id],
      );
      await database.query('DELETE FROM scada_points WHERE id = $1', [
        silent.id,
      ]);
    }
    operator.messages.length = 0;
    console.log(
      'PASS: realtime-screens / overview tells unmonitored and unread subsystems from normal ones',
    );

    // 通訊中斷：只有照明的離線設備數增加
    await set(null);
    const offline = await next(
      operator,
      (item) => of(item, 'lighting').offlineEquipment === offlineEquipment + 1,
    );
    assert.deepEqual(
      offline.subsystems.map((item) => item.id),
      ['lighting'],
    );
    assert.equal(of(offline, 'lighting').state, 'abnormal');
    const offlineEverything = await next(
      engineer,
      (item) => of(item, 'lighting').offlineEquipment === offlineEquipment + 1,
    );
    assert.deepEqual(
      others(offlineEverything),
      others(everything),
      '其他子系統不變',
    );
    console.log(
      'PASS: realtime-screens / overview counts offline equipment in viewable subsystems only',
    );

    await set(1);
    await next(
      operator,
      (item) =>
        of(item, 'lighting').unacknowledged === unacknowledged + 1 &&
        of(item, 'lighting').offlineEquipment === offlineEquipment,
    );
    const active = await (await api('/api/alarms?state=active')).json();
    const alarm = active.find((item) => item.ruleId === rule);
    // wait 也會比對已收到的訊息，先清掉舊訊息才能確定讀到確認之後的彙總
    operator.messages.length = 0;
    assert.equal(
      (
        await api(
          '/api/alarms/' + alarm.id + '/acknowledgement',
          administrator,
          'PUT',
        )
      ).status,
      204,
    );
    const acknowledged = await next(
      operator,
      (item) => of(item, 'lighting').unacknowledged === unacknowledged,
    );
    assert.equal(of(acknowledged, 'lighting').activeAlarms, activeAlarms + 1);
    assert.equal(
      of(acknowledged, 'lighting').state,
      'abnormal',
      '已確認但尚未恢復仍為異常',
    );
    console.log(
      'PASS: realtime-screens / overview follows unacknowledged alarm count',
    );

    operator.messages.length = 0;
    await set(0);
    const recovered = await next(
      operator,
      (item) => of(item, 'lighting').activeAlarms === activeAlarms,
    );
    assert.equal(of(recovered, 'lighting').state, state);
    console.log(
      'PASS: realtime-screens / acknowledged but unrecovered alarm keeps subsystem abnormal',
    );

    await delay(1500);
    operator.messages.length = 0;
    await delay(2500);
    assert.deepEqual(
      operator.messages.filter((frame) => frame.target === 'OverviewChanged'),
      [],
      '沒有變化不推送',
    );

    await saveRole([]);
    assert.deepEqual((await next(operator, () => true)).subsystems, []);
    assert.deepEqual((await snapshot(viewer)).subsystems, []);
    console.log(
      'PASS: realtime-screens / overview is silent when unchanged and drops revoked subsystems',
    );
  } finally {
    for (const client of sockets) client.close();
    await saveRole(['ventilation']);
    await database.query('DELETE FROM scada_alarm_events WHERE rule_id = $1', [
      rule,
    ]);
    await database.query('DELETE FROM scada_alarm_sources WHERE rule_id = $1', [
      rule,
    ]);
    await database.query('DELETE FROM scada_alarm_rules WHERE id = $1', [rule]);
    await database.query(
      'DELETE FROM scada_equipment_points WHERE equipment_id = $1',
      [equipment],
    );
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [
      equipment,
    ]);
    await database.query(
      'DELETE FROM scada_site_subsystem_pages WHERE page_id = $1',
      [page],
    );
    await database.query('DELETE FROM scada_site_pages WHERE id = $1', [page]);
    for (const id of subsystems) {
      const row = previous.find((item) => item.id === id);
      if (row)
        await database.query(
          'UPDATE scada_site_subsystems SET enabled = $2 WHERE id = $1',
          [id, row.enabled],
        );
      else
        await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [id]);
    }
  }
}

/** 規格「位址原始值」即時推送：限工程角色、最多 4 個模組、只送變化、收起或取消訂閱即停止診斷讀取。 */
export async function verifyDiagnosticSubscription(
  database,
  url,
  administrator,
) {
  const api = (path, cookie = administrator, method = 'GET', body) =>
    fetch(url + path, {
      method,
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const credentials = {
    username: 'diagnostic-operator',
    password: 'DiagnosticOperator2026!',
    role: 'operator',
  };
  assert.equal(
    (await api('/api/accounts', administrator, 'POST', credentials)).status,
    201,
  );
  const login = await api('/api/sessions', '', 'POST', {
    username: credentials.username,
    password: credentials.password,
  });
  assert.equal(login.status, 204);
  const operatorCookie = login.headers.get('set-cookie').split(';')[0];

  // 位址 0 已啟用（由採集讀取）；10、20 尚未被點位使用，只有診斷讀取會讀到
  const values = {};
  const slave = await startSlave(
    (unit, address) => values[`${unit}:${address}`] ?? unit * 100 + address,
  );
  const modules = [];
  const sockets = [];
  const connect = async (cookie) => {
    const client = await openSocket(url, cookie);
    sockets.push(client);
    return client;
  };
  try {
    const link = await addConnection(database, slave.port, 2000);
    for (const unit of [1, 2, 3, 4, 5]) {
      const module = await addModule(
        database,
        link,
        unit,
        `診斷模組 ${unit}`,
        unit === 1 ? [0] : [],
      );
      for (const address of [10, 20]) {
        const {
          rows: [point],
        } = await database.query(
          `
          WITH point AS (
            INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id
          )
          INSERT INTO scada_modbus_points (point_id, area, address)
          SELECT id, 'holdingRegister', $3 FROM point RETURNING point_id`,
          [module.id, `診斷 ${unit} ${address}`, address],
        );
        module[address] = point.point_id;
      }
      modules.push(module);
    }
    const [a, b] = modules;
    const screen = (...items) =>
      'diagnostic:' + items.map((item) => item.id).join(',');
    const pushed = 'ModuleReadingsChanged';
    const of = (module) => (frame) =>
      frame.target === pushed && frame.arguments[0].moduleId === module.id;
    const next = async (client, module) =>
      (await client.wait(of(module))).arguments[0];
    const valuesOf = (push) =>
      Object.fromEntries(
        push.changes.map((change) => [change.addressId, change.value]),
      );

    const operator = await connect(operatorCookie);
    const engineer = await connect(administrator);
    assert.ok(
      (await operator.call('SubscribeScreen', screen(a))).error,
      '操作員不得訂閱診斷讀值',
    );
    for (const invalid of [
      screen(...modules),
      'diagnostic:',
      'diagnostic:nothing',
      screen({ id: crypto.randomUUID() }),
    ]) {
      assert.ok(
        (await engineer.call('SubscribeScreen', invalid)).error,
        invalid,
      );
    }
    // 另開連線驗證上限，避免先前訂閱的推送混入後面的比對
    const widest = await connect(administrator);
    assert.equal(
      (await widest.call('SubscribeScreen', screen(...modules.slice(0, 4))))
        .error,
      undefined,
      '最多 4 個',
    );
    widest.close();

    assert.equal(
      (await engineer.call('SubscribeScreen', screen(a, b))).error,
      undefined,
    );
    const firstA = await next(engineer, a);
    assert.ok(Date.parse(firstA.readAt) > 0);
    assert.equal(valuesOf(firstA)[a[10]], 110);
    assert.equal(valuesOf(firstA)[a[20]], 120);
    assert.equal(valuesOf(await next(engineer, b))[b[10]], 210);
    await delay(7000);
    assert.deepEqual(
      engineer.messages.filter((frame) => frame.target === pushed),
      [],
      '沒有變化不推送',
    );

    values['1:10'] = 111;
    const changed = await next(engineer, a);
    assert.deepEqual(
      changed.changes,
      [{ addressId: a[10], value: 111 }],
      '只送有變化的位址',
    );
    assert.equal(
      operator.messages.filter((frame) => frame.target === pushed).length,
      0,
    );
    console.log(
      'PASS: diagnostic / engineers receive only changed address readings for up to four modules',
    );

    // 收起模組 B：改訂閱清單後不再收到 B
    assert.equal(
      (await engineer.call('SubscribeScreen', screen(a))).error,
      undefined,
    );
    engineer.messages.length = 0;
    values['2:10'] = 999;
    values['1:10'] = 112;
    await engineer.wait(
      (frame) => of(a)(frame) && valuesOf(frame.arguments[0])[a[10]] === 112,
    );
    values['1:10'] = 113;
    await engineer.wait(
      (frame) => of(a)(frame) && valuesOf(frame.arguments[0])[a[10]] === 113,
    );
    assert.deepEqual(engineer.messages.filter(of(b)), []);
    console.log('PASS: diagnostic / collapsed modules are no longer pushed');

    // 取消訂閱：未啟用位址不再被讀取，已啟用位址照常採集
    await engineer.call('UnsubscribeScreen');
    await delay(4000);
    const reads = (address) =>
      slave.requests.filter((request) => request.address === address).length;
    const [diagnosed, collected] = [reads(10) + reads(20), reads(0)];
    await delay(7000);
    assert.equal(reads(10) + reads(20), diagnosed, '沒有訂閱者時停止診斷讀取');
    assert.ok(reads(0) > collected, '採集照常進行');
    console.log(
      'PASS: diagnostic / unused addresses are not read once nobody subscribes',
    );
  } finally {
    for (const client of sockets) client.close();
    await database.query(
      'UPDATE scada_points SET enabled = false WHERE device_id = ANY($1)',
      [modules.map((module) => module.id)],
    );
    await slave.close();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = [
  {
    name: 'realtime-screens',
    seconds: 25,
    needs: ['page-subscriptions'],
    order: 320,
    run: async ({ url, administrator, client, shared }) => {
      await verifyRealtimeScreens(client, url, administrator, shared.demoPoint);
      await verifyOverview(client, url, administrator);
    },
  },
  {
    name: 'diagnostic-readings',
    seconds: 30,
    order: 325,
    run: async ({ url, administrator, client }) =>
      verifyDiagnosticSubscription(client, url, administrator),
  },
];
