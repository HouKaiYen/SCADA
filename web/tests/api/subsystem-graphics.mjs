import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { roleBody } from './role-fixtures.mjs';

/** 子系統頁面的圖控版面與子系統標記設定：讀寫、驗證、版本衝突與授權。 */
export async function verifySubsystemGraphics(url, administrator, database) {
  const admin = { Cookie: administrator, 'Content-Type': 'application/json' };
  const request = (path, headers = admin, method = 'GET', body) =>
    fetch(url + path, { headers, method, body: body && JSON.stringify(body) });
  const subsystem = 'surveillance';
  const pageId = randomUUID();
  const created = await database.query(
    'INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0) ON CONFLICT (id) DO NOTHING',
    [subsystem],
  );
  await database.query(
    'INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, $2, 0)',
    [pageId, 'graphic-layout-fixture'],
  );
  await database.query(
    'INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)',
    [subsystem, pageId],
  );
  const base = `/api/subsystem-graphics/${subsystem}`;
  const layout = base + '/pages/' + pageId;
  const equipment = randomUUID();
  assert.equal(
    (
      await request('/api/equipment', admin, 'POST', {
        id: equipment,
        name: '圖控版面設備',
        subsystemId: subsystem,
        pageId,
      })
    ).status,
    201,
  );
  const point = {
    id: 'light-1',
    name: '走廊',
    switchId: randomUUID(),
    kind: 'point',
    x: 100,
    y: 200,
  };
  const area = {
    id: 'light-2',
    name: '大廳',
    switchId: point.switchId,
    kind: 'area',
    points: [
      { x: 0, y: 0 },
      { x: 600, y: 0 },
      { x: 600, y: 400 },
    ],
    holes: [
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
        { x: 200, y: 200 },
      ],
    ],
  };
  const body = (version, extra = {}) => ({
    version,
    positions: [{ equipmentId: equipment, x: 25, y: 75 }],
    lights: [point, area],
    ...extra,
  });
  const login = async (username, role) => {
    assert.equal(
      (
        await request('/api/accounts', admin, 'POST', {
          username,
          password: 'GraphicLayout2026!',
          role,
        })
      ).status,
      201,
    );
    const response = await request(
      '/api/sessions',
      { 'Content-Type': 'application/json' },
      'POST',
      {
        username,
        password: 'GraphicLayout2026!',
      },
    );
    assert.equal(response.status, 204);
    return {
      ...admin,
      Cookie: response.headers.get('set-cookie').split(';')[0],
    };
  };
  try {
    assert.equal((await request(layout, {})).status, 401);
    // 尚未儲存：空版面、版本 0；頁面不屬於該子系統為 404
    const empty = await (await request(layout)).json();
    assert.deepEqual(empty, { version: 0, positions: [], lights: [] });
    assert.equal(
      (
        await request(
          `/api/subsystem-graphics/${subsystem}/pages/${randomUUID()}`,
        )
      ).status,
      404,
    );

    // 驗證：輪廓至少三點、座標範圍、燈具編號不可重複、不明種類
    const invalid = [
      body(0, { lights: [{ ...area, points: area.points.slice(0, 2) }] }),
      body(0, { positions: [{ equipmentId: equipment, x: 101, y: 5 }] }),
      body(0, { lights: [point, { ...point }] }),
      body(0, { lights: [{ ...point, x: 2000 }] }),
      body(0, { lights: [{ ...point, kind: 'line' }] }),
    ];
    for (const input of invalid)
      assert.equal((await request(layout, admin, 'PUT', input)).status, 400);

    assert.equal((await request(layout, admin, 'PUT', body(0))).status, 200);
    const saved = await (await request(layout)).json();
    assert.equal(saved.version, 1);
    assert.deepEqual(saved.positions, body(0).positions);
    assert.deepEqual(
      saved.lights.map((item) => item.id),
      ['light-1', 'light-2'],
    );
    assert.equal(saved.lights[1].holes[0].length, 3);
    assert.equal((await request(layout, admin, 'PUT', body(0))).status, 409);
    assert.equal(
      (await request(layout, admin, 'PUT', body(1, { lights: [] }))).status,
      200,
    );
    assert.deepEqual((await (await request(layout)).json()).lights, []);

    // 子系統標記設定：預設值、版本衝突、範圍
    assert.deepEqual(await (await request(base + '/settings')).json(), {
      revision: 0,
      markerSize: 60,
      showLabels: false,
      equipmentDisplay: [
        {
          equipmentId: equipment,
          showMarkerName: false,
          showBesidePlan: false,
        },
      ],
    });
    assert.equal(
      (
        await request(base + '/settings', admin, 'PUT', {
          revision: 0,
          markerSize: 10,
          showLabels: true,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(base + '/settings', admin, 'PUT', {
          revision: 0,
          markerSize: 80,
          showLabels: true,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await request(base + '/settings', admin, 'PUT', {
          revision: 0,
          markerSize: 90,
          showLabels: true,
        })
      ).status,
      409,
    );
    assert.deepEqual(await (await request(base + '/settings')).json(), {
      revision: 1,
      markerSize: 80,
      showLabels: true,
      equipmentDisplay: [
        { equipmentId: equipment, showMarkerName: true, showBesidePlan: false },
      ],
    });
    const display = {
      equipmentId: equipment,
      showMarkerName: false,
      showBesidePlan: true,
    };
    const saveDisplay = (revision, equipmentDisplay) =>
      request(base + '/settings', admin, 'PUT', {
        revision,
        markerSize: 80,
        showLabels: true,
        equipmentDisplay,
      });
    assert.equal((await saveDisplay(1, [display, display])).status, 400);
    assert.equal(
      (
        await saveDisplay(1, [
          display,
          { ...display, equipmentId: randomUUID() },
        ])
      ).status,
      400,
    );
    const stored = await saveDisplay(1, [display]);
    assert.equal(stored.status, 200);
    assert.deepEqual((await stored.json()).equipmentDisplay, [display]);
    assert.equal((await saveDisplay(1, [])).status, 409);
    assert.equal((await saveDisplay(2)).status, 200);
    assert.deepEqual(
      (await (await request(base + '/settings')).json()).equipmentDisplay,
      [display],
    );
    // 只影響這個子系統：其他子系統仍是預設值
    const elsewhere = 'graphic-settings-other';
    await database.query(
      'INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)',
      [elsewhere],
    );
    const untouched = await request(
      `/api/subsystem-graphics/${elsewhere}/settings`,
    );
    await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [
      elsewhere,
    ]);
    assert.deepEqual(await untouched.json(), {
      revision: 0,
      markerSize: 60,
      showLabels: false,
      equipmentDisplay: [],
    });
    assert.equal(
      (await request('/api/subsystem-graphics/nowhere/settings')).status,
      404,
    );

    // 授權：有查看權限可讀不可寫；沒有該子系統的查看授權不可讀
    const viewer = await login('graphic-layout-viewer', 'viewer');
    assert.equal((await request(layout, viewer)).status, 200);
    assert.equal((await request(base + '/settings', viewer)).status, 200);
    assert.equal((await request(layout, viewer, 'PUT', body(2))).status, 403);
    assert.equal(
      (
        await request(base + '/settings', viewer, 'PUT', {
          revision: 1,
          markerSize: 70,
          showLabels: false,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request(
          '/api/roles/layout-none',
          admin,
          'PUT',
          roleBody('無授權'),
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(
          '/api/accounts/graphic-layout-viewer/role',
          admin,
          'PUT',
          { roleId: 'layout-none' },
        )
      ).status,
      200,
    );
    assert.equal((await request(layout, viewer)).status, 403);
    assert.equal((await request(base + '/settings', viewer)).status, 403);
  } finally {
    await request('/api/accounts/graphic-layout-viewer/role', admin, 'PUT', {
      roleId: 'viewer',
    });
    await request('/api/roles/layout-none', admin, 'DELETE');
    await database.query('DELETE FROM scada_equipment WHERE id = $1', [
      equipment,
    ]);
    await database.query(
      'DELETE FROM scada_site_subsystem_pages WHERE page_id = $1',
      [pageId],
    );
    await database.query('DELETE FROM scada_site_pages WHERE id = $1', [
      pageId,
    ]);
    await database.query(
      'DELETE FROM scada_graphic_settings WHERE subsystem_id = $1',
      [subsystem],
    );
    if (created.rowCount === 1)
      await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [
        subsystem,
      ]);
  }
  console.log(
    'PASS: subsystem-graphics / layout, lights and marker settings are validated, versioned and authorized',
  );
}

// 規格 data-integrity「標記位置隨設備與點位移除」「圖控版面隨頁面使用範圍存在」。
export async function verifyGraphicMarkers(url, administrator, database) {
  const headers = { Cookie: administrator, 'Content-Type': 'application/json' };
  const request = (path, method = 'GET', body) =>
    fetch(url + path, { headers, method, body: body && JSON.stringify(body) });
  const subsystem = 'surveillance';
  const [home, other] = [randomUUID(), randomUUID()];
  const created = await database.query(
    'INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0) ON CONFLICT (id) DO NOTHING',
    [subsystem],
  );
  for (const page of [home, other]) {
    await database.query(
      'INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, $2, 0)',
      [page, 'marker-' + page.slice(0, 8)],
    );
    await database.query(
      'INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)',
      [subsystem, page],
    );
  }
  const [kept, removed] = [randomUUID(), randomUUID()];
  for (const [id, name] of [
    [kept, 'AHU-01'],
    [removed, 'AHU-02'],
  ]) {
    assert.equal(
      (
        await request('/api/equipment', 'POST', {
          id,
          name,
          subsystemId: subsystem,
          pageId: home,
        })
      ).status,
      201,
    );
  }
  const {
    rows: [device],
  } = await database.query(`
    INSERT INTO scada_devices (category_code, name, protocol) VALUES ('surveillance', 'Marker fixture', 'simulation') RETURNING id`);
  const points = [];
  for (const [order, name] of ['run', 'fault'].entries()) {
    const {
      rows: [point],
    } = await database.query(
      'INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id',
      [device.id, name],
    );
    await database.query(
      `INSERT INTO scada_equipment_points (equipment_id, point_id, display_order, off_text, on_text, unit)
      VALUES ($1, $2, $3, '', '', '')`,
      [kept, point.id, order],
    );
    points.push(point.id);
  }
  const layout = (page) => `/api/subsystem-graphics/${subsystem}/pages/${page}`;
  const read = async (page) => (await request(layout(page))).json();
  const light = {
    id: 'light-1',
    name: '走廊',
    switchId: randomUUID(),
    kind: 'point',
    x: 100,
    y: 200,
  };
  const at = (equipmentId, x = 10, y = 20) => ({ equipmentId, x, y });
  const positions = [
    at(kept),
    at(removed, 30, 40),
    at('point:' + points[0], 50, 60),
    at('point:' + points[1], 70, 80),
  ];
  const sorted = (list) =>
    [...list].sort((a, b) => a.equipmentId.localeCompare(b.equipmentId));
  try {
    for (const page of [home, other]) {
      assert.equal(
        (
          await request(layout(page), 'PUT', {
            version: 0,
            positions,
            lights: [light],
          })
        ).status,
        200,
      );
    }
    assert.deepEqual(sorted((await read(home)).positions), sorted(positions));
    // 跨子系統放置設備與單點，各自沿用原設備的設定，只有原屬子系統可修改。
    const foreign = 'graphic-marker-other';
    const foreignBase = '/api/subsystem-graphics/' + foreign;
    await database.query(
      'INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 1)',
      [foreign],
    );
    try {
      await database.query(
        'INSERT INTO scada_site_subsystem_pages (subsystem_id, page_id) VALUES ($1, $2)',
        [foreign, home],
      );
      assert.equal(
        (
          await request(foreignBase + '/pages/' + home, 'PUT', {
            version: 0,
            positions: [at(removed), at('point:' + points[0])],
            lights: [],
          })
        ).status,
        200,
      );
      const display = {
        equipmentId: kept,
        showMarkerName: true,
        showBesidePlan: false,
      };
      const input = {
        revision: 0,
        markerSize: 60,
        showLabels: false,
        equipmentDisplay: [display],
      };
      assert.equal(
        (await request(foreignBase + '/settings', 'PUT', input)).status,
        400,
      );
      assert.equal(
        (
          await request(
            '/api/subsystem-graphics/' + subsystem + '/settings',
            'PUT',
            input,
          )
        ).status,
        200,
      );
      const shared = await (await request(foreignBase + '/settings')).json();
      assert.deepEqual(
        sorted(shared.equipmentDisplay),
        sorted([
          display,
          {
            equipmentId: removed,
            showMarkerName: false,
            showBesidePlan: false,
          },
        ]),
      );
    } finally {
      await database.query(
        'DELETE FROM scada_site_subsystem_pages WHERE subsystem_id = $1',
        [foreign],
      );
      await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [
        foreign,
      ]);
      await database.query(
        'DELETE FROM scada_graphic_settings WHERE subsystem_id = $1',
        [subsystem],
      );
    }
    const {
      rows: [audit],
    } = await database.query(
      "SELECT count(*)::int AS count FROM scada_audit_events WHERE operation = 'graphics.layout-save'",
    );
    assert.ok(audit.count > 0);

    // 引用不存在的設備或點位：整份拒絕，原版面不變
    for (const missing of [randomUUID(), 'point:' + randomUUID()]) {
      const refused = await request(layout(home), 'PUT', {
        version: 1,
        positions: [at(kept, 1, 1), at(missing)],
        lights: [],
      });
      assert.equal(refused.status, 409);
      assert.equal((await refused.json()).code, 'missingReference');
    }
    for (const invalid of [[at('AHU-01')], [at(kept), at(kept)]]) {
      assert.equal(
        (
          await request(layout(home), 'PUT', {
            version: 1,
            positions: invalid,
            lights: [],
          })
        ).status,
        400,
      );
    }
    const unchanged = await read(home);
    assert.deepEqual(
      [unchanged.version, sorted(unchanged.positions), unchanged.lights.length],
      [1, sorted(positions), 1],
    );

    // 子系統未使用的頁面：404 且不建立資料
    const unused = randomUUID();
    await database.query(
      'INSERT INTO scada_site_pages (id, name, sort_order) VALUES ($1, $2, 0)',
      [unused, 'marker-unused'],
    );
    assert.equal(
      (
        await request(layout(unused), 'PUT', {
          version: 0,
          positions: [],
          lights: [],
        })
      ).status,
      404,
    );
    const {
      rows: [stored],
    } = await database.query(
      'SELECT count(*)::int AS count FROM scada_graphic_pages WHERE page_id = $1',
      [unused],
    );
    assert.equal(stored.count, 0);
    await database.query('DELETE FROM scada_site_pages WHERE id = $1', [
      unused,
    ]);

    // 頁面改名：版面以頁面識別碼關聯，內容不變
    await database.query(
      'UPDATE scada_site_pages SET name = $2 WHERE id = $1',
      [home, 'marker-renamed-' + home.slice(0, 8)],
    );
    assert.deepEqual(await read(home), unchanged);

    // 刪除設備：只移除它的位置
    assert.equal(
      (await request('/api/equipment/' + removed, 'DELETE')).status,
      204,
    );
    const remaining = positions.filter((item) => item.equipmentId !== removed);
    assert.deepEqual(sorted((await read(home)).positions), sorted(remaining));

    // 刪除點位：只移除該單點標記
    const {
      rows: [item],
    } = await database.query(
      'SELECT revision FROM scada_equipment WHERE id = $1',
      [kept],
    );
    await database.query(
      'DELETE FROM scada_equipment_points WHERE point_id = $1',
      [points[1]],
    );
    const afterPoint = remaining.filter(
      (entry) => entry.equipmentId !== 'point:' + points[1],
    );
    assert.deepEqual(sorted((await read(home)).positions), sorted(afterPoint));
    assert.equal((await read(home)).lights.length, 1);

    // 設備換頁：原頁面移除設備位置；另外放置的單點與其他頁面不變
    const moved = await request('/api/equipment/' + kept, 'PUT', {
      revision: item.revision,
      name: 'AHU-01',
      subsystemId: subsystem,
      pageId: other,
      icon: null,
      showBesidePlan: false,
    });
    assert.equal(moved.status, 200, await moved.clone().text());
    assert.deepEqual((await read(home)).positions, [
      at('point:' + points[0], 50, 60),
    ]);
    assert.deepEqual(sorted((await read(other)).positions), sorted(afterPoint));
    console.log(
      'PASS: data-integrity / graphic markers follow equipment and points, and reject missing references',
    );
  } finally {
    await database.query('DELETE FROM scada_equipment WHERE id = ANY($1)', [
      [kept, removed],
    ]);
    await database.query(
      'DELETE FROM scada_site_subsystem_pages WHERE page_id = ANY($1)',
      [[home, other]],
    );
    await database.query('DELETE FROM scada_site_pages WHERE id = ANY($1)', [
      [home, other],
    ]);
    await database.query('DELETE FROM scada_points WHERE device_id = $1', [
      device.id,
    ]);
    await database.query('DELETE FROM scada_devices WHERE id = $1', [
      device.id,
    ]);
    if (created.rowCount === 1)
      await database.query('DELETE FROM scada_site_subsystems WHERE id = $1', [
        subsystem,
      ]);
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'subsystem-graphics',
  order: 190,
  run: async ({ url, administrator, client }) => {
    await verifySubsystemGraphics(url, administrator, client);
    await verifyGraphicMarkers(url, administrator, client);
  },
};
