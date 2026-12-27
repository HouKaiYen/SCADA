import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { entry, nextMinute, siteTime } from './schedule-fixtures.mjs';
import { releaseEndpoint, shutdownOf } from './modbus-slave.mjs';

/** 會記錄寫入的 Modbus TCP 從站（站號 1）：支援讀 Coil／暫存器與寫單一 Coil、單一暫存器、多個暫存器。 */
export function startSlave() {
  const coils = new Map();
  const registers = new Map();
  const writes = [];
  /** 這些 Coil 位址的寫入回覆例外；refused 記錄被拒絕的嘗試。 */
  const failing = new Set();
  const refused = [];
  const server = createServer((socket) => {
    socket.on('error', () => socket.destroy());
    let input = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      input = Buffer.concat([input, chunk]);
      while (input.length >= 7 && input.length >= 6 + input.readUInt16BE(4)) {
        const length = 6 + input.readUInt16BE(4);
        const frame = input.subarray(0, length);
        input = input.subarray(length);
        const function_ = frame[7];
        const address = frame.readUInt16BE(8);
        const head = (pdu) => {
          const reply = Buffer.alloc(7 + pdu.length);
          frame.copy(reply, 0, 0, 7);
          reply.writeUInt16BE(1 + pdu.length, 4);
          pdu.copy(reply, 7);
          return reply;
        };
        if (function_ === 1) {
          const count = frame.readUInt16BE(10);
          const bytes = Buffer.alloc(Math.ceil(count / 8));
          for (let index = 0; index < count; index++)
            if (coils.get(address + index))
              bytes[index >> 3] |= 1 << (index & 7);
          socket.write(
            head(Buffer.concat([Buffer.from([1, bytes.length]), bytes])),
          );
        } else if (function_ === 3) {
          const count = frame.readUInt16BE(10);
          const bytes = Buffer.alloc(count * 2);
          for (let index = 0; index < count; index++)
            bytes.writeUInt16BE(registers.get(address + index) ?? 0, index * 2);
          socket.write(
            head(Buffer.concat([Buffer.from([3, bytes.length]), bytes])),
          );
        } else if (function_ === 5 && failing.has(address)) {
          refused.push({ address });
          socket.write(head(Buffer.from([0x85, 4])));
        } else if (function_ === 5) {
          const on = frame.readUInt16BE(10) === 0xff00;
          coils.set(address, on);
          writes.push({ function: 5, address, value: on ? 1 : 0 });
          socket.write(head(frame.subarray(7, 12)));
        } else if (function_ === 6) {
          const value = frame.readUInt16BE(10);
          registers.set(address, value);
          writes.push({ function: 6, address, value });
          socket.write(head(frame.subarray(7, 12)));
        } else if (function_ === 16) {
          const count = frame.readUInt16BE(10);
          const values = Array.from({ length: count }, (_, index) =>
            frame.readUInt16BE(13 + index * 2),
          );
          values.forEach((value, index) =>
            registers.set(address + index, value),
          );
          writes.push({ function: 16, address, values });
          socket.write(head(frame.subarray(7, 12)));
        }
      }
    });
  });
  const close = shutdownOf(server);
  server.listen(0, '127.0.0.1');
  return { server, coils, registers, writes, failing, refused, close };
}

// OpenSpec add-equipment-point-mapping / 控制：設備點位依解碼的反向寫入 Modbus，並以實際值確認。
export async function verifyEquipmentPointControl(client, url, administrator) {
  const slave = startSlave();
  await once(slave.server, 'listening');
  try {
    const json = (cookie) => ({
      Cookie: cookie,
      'Content-Type': 'application/json',
    });
    const send = (method, path, body, cookie = administrator) =>
      fetch(url + path, {
        method,
        headers: json(cookie),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const site = await (await send('GET', '/api/site/configuration')).json();
    const page = site.subsystems.find((item) => item.id === 'hvac').pageIds[0];

    await releaseEndpoint(client, slave.server.address().port);
    const {
      rows: [link],
    } = await client.query(
      `
      INSERT INTO scada_modbus_connections (id, transport, host, port, timeout_ms, retries)
      VALUES (gen_random_uuid(), 'tcp', '127.0.0.1', $1, 500, 0) RETURNING id`,
      [slave.server.address().port],
    );
    const {
      rows: [device],
    } = await client.query(
      `
      WITH device AS (
        INSERT INTO scada_devices (category_code, name, protocol) VALUES ('hvac', 'IO-CTRL', 'modbus') RETURNING id
      ), settings AS (
        INSERT INTO scada_modbus_devices (device_id, connection_id, transport, unit_id) SELECT id, $1, 'tcp', 1 FROM device
      ) SELECT id FROM device`,
      [link.id],
    );
    const address = {};
    for (const [key, area, number] of [
      ['start', 'coil', 0],
      ['button', 'coil', 1],
      ['sp0', 'holdingRegister', 0],
      ['sp1', 'holdingRegister', 1],
      ['flags', 'holdingRegister', 5],
      ['mode', 'holdingRegister', 6],
      ['sensor', 'coil', 2],
    ]) {
      const {
        rows: [point],
      } = await client.query(
        `
        WITH point AS (INSERT INTO scada_points (device_id, name, enabled) VALUES ($1, $2, false) RETURNING id)
        INSERT INTO scada_modbus_points (point_id, area, address) SELECT id, $3, $4 FROM point RETURNING point_id`,
        [device.id, 'CTRL ' + key, area, number],
      );
      address[key] = point.point_id;
    }
    slave.registers.set(5, 0b0000_0000_1111_0000);

    const equipment = crypto.randomUUID();
    assert.equal(
      (
        await send('POST', '/api/equipment', {
          id: equipment,
          name: '控制測試 AHU',
          subsystemId: 'hvac',
          pageId: page,
        })
      ).status,
      201,
    );
    const id = {
      start: crypto.randomUUID(),
      button: crypto.randomUUID(),
      setpoint: crypto.randomUUID(),
      bit: crypto.randomUUID(),
      mode: crypto.randomUUID(),
      readOnly: crypto.randomUUID(),
    };
    const control = { writable: true, feedbackTimeoutMs: 5000 };
    const points = [
      {
        id: id.start,
        name: '啟停',
        addressId: address.start,
        decode: { mode: 'direct', invert: true },
        ...control,
      },
      {
        id: id.button,
        name: '復歸',
        addressId: address.button,
        decode: { mode: 'direct' },
        ...control,
        pulse: true,
      },
      {
        id: id.setpoint,
        name: '溫度設定',
        addressId: address.sp0,
        ...control,
        decode: { mode: 'registers', format: 'float32', lowWordFirst: true },
      },
      {
        id: id.bit,
        name: '旁通',
        addressId: address.flags,
        decode: { mode: 'registerBit', bit: 3 },
        ...control,
      },
      {
        id: id.mode,
        name: '運轉模式',
        addressId: address.mode,
        decode: { mode: 'codeMap' },
        ...control,
        // 代碼 0 代表開，兩個代碼各有自己的圖示
        states: [
          {
            code: 0,
            text: '自動',
            icon: 'fan',
            iconState: 'running',
            isOn: true,
          },
          { code: 255, text: '手動', icon: 'fan', iconState: 'stopped' },
        ],
      },
    ];
    const published = await send(
      'PUT',
      '/api/equipment/' + equipment + '/points',
      { revision: 0, runPointId: null, cardRows: [], points },
    );
    assert.equal(published.status, 200, await published.clone().text());

    // 代碼的圖示與開代碼隨點位設定保存，設定畫面與監控畫面讀到同樣的內容
    const states = [
      {
        code: 0,
        text: '自動',
        level: null,
        icon: 'fan',
        iconState: 'running',
        isOn: true,
      },
      {
        code: 255,
        text: '手動',
        level: null,
        icon: 'fan',
        iconState: 'stopped',
        isOn: false,
      },
    ];
    const saved = await (
      await send('GET', `/api/equipment/${equipment}/points`)
    ).json();
    assert.deepEqual(
      saved.points.find((point) => point.id === id.mode).states,
      states,
    );
    const snapshot = await (
      await send('GET', `/api/screens/page:hvac:${page}/snapshot`)
    ).json();
    assert.deepEqual(
      snapshot.equipment
        .find((item) => item.id === equipment)
        .points.find((point) => point.id === id.mode).states,
      states,
    );

    // 唯讀角色沒有任何手動控制權（操作員內建角色可控制全部設備，不適合作為被拒對象）
    const viewer = await (async () => {
      const account = {
        username: 'points-viewer',
        password: 'PointsViewer2026!',
      };
      const created = await fetch(url + '/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: administrator },
        body: JSON.stringify({ ...account, role: 'viewer' }),
      });
      assert.equal(created.status, 201);
      const response = await fetch(url + '/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(account),
      });
      assert.equal(response.status, 204);
      return response.headers.get('set-cookie').split(';')[0];
    })();
    const control_ = (point, value, cookie = administrator) =>
      send('POST', `/api/points/${point}/commands`, { value }, cookie);
    const written = async (point, value) => {
      const response = await control_(point, value);
      assert.equal(response.status, 200);
      return response.json();
    };

    // 反向的開關：要開（1）時寫 Coil 0，實際值讀回後確認
    let result = await written(id.start, 1);
    assert.deepEqual(
      [result.outcome, result.feedback],
      ['written', 'confirmed'],
    );
    assert.deepEqual(slave.writes.at(-1), {
      function: 5,
      address: 0,
      value: 0,
    });
    // 溫度設定值 float32、低字組在前：18.5 = 0x41940000 → [0x0000, 0x4194]
    result = await written(id.setpoint, 18.5);
    assert.deepEqual(
      [result.outcome, result.feedback],
      ['written', 'confirmed'],
    );
    assert.deepEqual(slave.writes.at(-1), {
      function: 16,
      address: 0,
      values: [0x0000, 0x4194],
    });
    // 暫存器位元：只改位元 3，其餘位元保留
    result = await written(id.bit, 1);
    assert.equal(result.feedback, 'confirmed');
    assert.equal(slave.registers.get(5), 0b0000_0000_1111_1000);
    assert.equal(slave.writes.at(-1).function, 6);
    // 代碼對照：寫入代碼值 255
    result = await written(id.mode, 255);
    assert.equal(result.feedback, 'confirmed');
    assert.deepEqual(slave.writes.at(-1), {
      function: 6,
      address: 6,
      value: 255,
    });
    // 切到開：寫入代表開的代碼 0
    result = await written(id.mode, 0);
    assert.equal(result.feedback, 'confirmed');
    assert.deepEqual(slave.writes.at(-1), {
      function: 6,
      address: 6,
      value: 0,
    });
    // 按鈕式：只送出「開」
    result = await written(id.button, 1);
    assert.equal(result.outcome, 'written');
    assert.deepEqual(slave.writes.at(-1), {
      function: 5,
      address: 1,
      value: 1,
    });

    // 被拒絕的控制不會寫入：按鈕送 0、不在代碼對照內、型別無法表示、唯讀角色沒有授權
    const count = slave.writes.length;
    assert.equal((await control_(id.button, 0)).status, 403);
    assert.equal((await control_(id.mode, 7)).status, 403);
    assert.equal((await control_(id.start, 2)).status, 403);
    assert.equal((await control_(id.setpoint, 18.5, viewer)).status, 403);
    assert.equal((await control_(crypto.randomUUID(), 1)).status, 403);
    assert.equal(slave.writes.length, count, '被拒絕的控制沒有送出任何寫入');
    // OpenSpec add-schedule-targets-and-control-history / 控制紀錄保存來源名稱與未執行原因
    const reasons =
      await client.query(`SELECT "Actor" <> 'admin' AS viewer, "Reason" AS reason, "Value" AS value, "PointId" AS point
      FROM scada_equipment_control_audit WHERE "Outcome" = 'rejected' ORDER BY "AcceptedAt"`);
    assert.deepEqual(
      reasons.rows
        .filter((row) => Object.values(id).includes(row.point))
        .map((row) => [row.viewer, row.reason]),
      [
        [false, 'invalidTarget'],
        [false, 'invalidTarget'],
        [false, 'invalidTarget'],
        [true, 'forbidden'],
      ],
    );

    const manual = await client.query(
      `SELECT DISTINCT "SourceName" AS name, "ScheduleId" AS schedule FROM scada_equipment_control_audit
      WHERE "PointId" = ANY($1) AND "Actor" = 'admin'`,
      [Object.values(id)],
    );
    assert.deepEqual(manual.rows, [{ name: 'admin', schedule: null }]);
    assert.equal(
      (await send('POST', `/api/points/${id.start}/commands`, { value: 1 }, ''))
        .status,
      401,
    );
    assert.equal(
      (await send('POST', `/api/points/${id.start}/control`, { value: 1 }))
        .status,
      404,
      '舊控制路徑已移除',
    );

    // 稽核：每次控制（含被拒絕）都有紀錄
    const audit = await client.query(
      'SELECT "Outcome" AS outcome, count(*)::int AS count FROM scada_equipment_control_audit WHERE "PointId" = ANY($1) GROUP BY "Outcome"',
      [Object.values(id)],
    );
    const counts = Object.fromEntries(
      audit.rows.map((row) => [row.outcome, row.count]),
    );
    assert.deepEqual([counts.written, counts.rejected], [6, 4]);
    console.log(
      'PASS: equipment-control / equipment points write Modbus by inverse decoding and confirm with feedback, code icons and on code persist',
    );

    // Modbus 點位沒有優先權可交還
    const writeCount = slave.writes.length;
    assert.equal(
      (
        await send('POST', `/api/points/${id.start}/commands`, {
          kind: 'release',
        })
      ).status,
      400,
    );
    assert.equal(slave.writes.length, writeCount);

    // OpenSpec add-schedule-targets-and-control-history / 排程控制設備點位與警報開關
    id.sensor = crypto.randomUUID();
    const sensor = {
      id: id.sensor,
      name: '濾網壓差',
      addressId: address.sensor,
      decode: { mode: 'direct' },
      alarm: {
        enabled: true,
        condition: 'on',
        text: '濾網堵塞',
        level: 3,
        armingSwitch: true,
      },
    };
    assert.equal(
      (
        await send('PUT', '/api/equipment/' + equipment + '/points', {
          revision: 1,
          runPointId: null,
          cardRows: [],
          points: [...points, sensor],
        })
      ).status,
      200,
    );

    const scheduleId = crypto.randomUUID();
    const schedule = '/api/control/schedules/' + scheduleId;
    const targets = [id.start, id.mode, id.setpoint, id.button, id.bit].map(
      (pointId) => ({ kind: 'control', pointId }),
    );
    targets.push({ kind: 'arming', pointId: id.sensor });
    const actions = [
      { target: 0, op: 'set', value: 1 },
      { target: 1, op: 'set', value: 0 },
      { target: 2, op: 'set', value: 19.5 },
      { target: 3, op: 'pulse' },
      { target: 4, op: 'set', value: 0 },
      { target: 5, op: 'disarm' },
    ];
    const draft = (revision, rowActions, date, time) =>
      send('PUT', schedule + '/draft', {
        revision,
        definition: {
          name: 'BDD 辦公區',
          mode: 'once',
          date,
          holidays: [],
          targets,
          entries: [entry(time, ...rowActions)],
        },
      });
    // 對象不支援的動作不能儲存：按鈕寫值、開關送出、代碼表以外的代碼、開關寫 2
    for (const invalid of [
      { target: 3, op: 'set', value: 1 },
      { target: 0, op: 'pulse' },
      { target: 1, op: 'set', value: 7 },
      { target: 0, op: 'set', value: 2 },
    ]) {
      const at = siteTime(nextMinute());
      assert.equal(
        (await draft(0, [invalid], at.date, at.time)).status,
        400,
        JSON.stringify(invalid),
      );
    }
    const fireAt = nextMinute(10000);
    const { date, time } = siteTime(fireAt);
    assert.equal((await draft(0, actions, date, time)).status, 200);
    assert.equal(
      (await send('POST', schedule + '/revisions?revision=1', {})).status,
      201,
    );
    assert.equal(
      (await send('PATCH', schedule + '?revision=2', { enabled: true })).status,
      200,
    );

    // 發布後代碼 0 從代碼表刪除、旁通改為唯讀：這兩個對象無效，其他照常
    const changed = points.map((point) =>
      point.id === id.mode
        ? { ...point, states: [{ code: 255, text: '手動' }] }
        : point.id === id.bit
          ? { ...point, writable: false, feedbackTimeoutMs: null }
          : point,
    );
    const republished = await send(
      'PUT',
      '/api/equipment/' + equipment + '/points',
      {
        revision: 2,
        runPointId: null,
        cardRows: [],
        points: [...changed, sensor],
      },
    );
    assert.equal(republished.status, 200, await republished.clone().text());
    const monitoring = await (
      await send('GET', `/api/screens/page:hvac:${page}/snapshot`)
    ).json();
    const next = monitoring.arming.find(
      (item) => item.pointId === id.sensor,
    ).next;
    assert.deepEqual(
      [next?.armed, next && Date.parse(next.at)],
      [false, fireAt.getTime()],
      '其他對象無效時仍列出下次排程',
    );

    const before = slave.writes.length;
    const scheduled = async () =>
      (
        await client.query(
          `
      SELECT "Id" AS id, "PointId" AS point, "Outcome" AS outcome, "Feedback" AS feedback, "Reason" AS reason,
        "SourceName" AS name, "ScheduleId" AS schedule, "OverriddenById" AS overridden FROM scada_equipment_control_audit
      WHERE "Source" = 'Schedule' AND "PointId" = ANY($1)`,
          [Object.values(id)],
        )
      ).rows;
    let rows = [];
    for (let attempt = 0; attempt < 900; attempt++) {
      rows = await scheduled();
      if (
        rows.length === 6 &&
        rows.every(
          (row) =>
            row.outcome !== 'pending' &&
            !(row.outcome === 'written' && !row.feedback),
        )
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const byPoint = Object.fromEntries(
      rows.map((row) => [row.point, [row.outcome, row.feedback]]),
    );
    assert.deepEqual(
      [byPoint[id.mode], byPoint[id.bit]],
      [
        ['skipped', null],
        ['skipped', null],
      ],
    );
    assert.deepEqual(
      rows.filter((row) => row.outcome === 'skipped').map((row) => row.reason),
      ['invalidTarget', 'invalidTarget'],
    );
    assert.deepEqual(
      [...new Set(rows.map((row) => row.name + '|' + row.schedule))],
      ['BDD 辦公區|' + scheduleId],
    );
    assert.deepEqual(
      [byPoint[id.start], byPoint[id.setpoint], byPoint[id.sensor]],
      [
        ['written', 'confirmed'],
        ['written', 'confirmed'],
        ['written', 'confirmed'],
      ],
    );
    assert.equal(byPoint[id.button][0], 'written');
    // 反向開關寫 0、19.5 的 float32（低字組在前）、按鈕送出 1
    assert.deepEqual(
      slave.writes
        .slice(before)
        .sort((a, b) => a.function - b.function || a.address - b.address),
      [
        { function: 5, address: 0, value: 0 },
        { function: 5, address: 1, value: 1 },
        { function: 16, address: 0, values: [0x0000, 0x419c] },
      ],
    );
    assert.equal(
      (
        await client.query(
          'SELECT armed FROM scada_point_arming WHERE point_id = $1',
          [id.sensor],
        )
      ).rows[0].armed,
      false,
    );
    console.log(
      'PASS: schedules / equipment points and alarm arming run together and invalid targets are skipped with audit',
    );

    // 排程命令之後手動改成不同的值：記錄覆蓋者；寫入相同的值不算覆蓋
    const overriddenBy = async (point) =>
      (await scheduled()).find((row) => row.point === point).overridden;
    const off = await (await control_(id.start, 0)).json();
    assert.equal(await overriddenBy(id.start), off.id);
    assert.equal((await control_(id.setpoint, 19.5)).status, 200);
    assert.equal(await overriddenBy(id.setpoint), null);
    console.log(
      'PASS: control-history / commands keep source name, schedule, reason and what overrode them',
    );

    // OpenSpec 排程發布與權限 / 部分對象無效的排程可重新啟用；儲存草稿與發布仍要求全部對象有效
    const enable = async (revision, enabled) =>
      (await send('PATCH', schedule + '?revision=' + revision, { enabled }))
        .status;
    assert.equal(await enable(3, false), 200);
    assert.equal(await enable(4, true), 200, '部分對象無效仍可重新啟用');
    assert.equal(await enable(5, false), 200);
    assert.equal(
      (await draft(6, actions, date, time)).status,
      400,
      '含無效對象的草稿不可儲存',
    );
    assert.equal(
      (await send('POST', schedule + '/revisions?revision=6', {})).status,
      400,
      '含無效對象不可發布',
    );
    // 全部對象失效（全部唯讀、取消警報開關）後不可啟用
    const readOnly = changed.map((point) => ({
      ...point,
      writable: false,
      feedbackTimeoutMs: null,
      pulse: false,
    }));
    const withdrawn = await send(
      'PUT',
      '/api/equipment/' + equipment + '/points',
      {
        revision: 3,
        runPointId: null,
        cardRows: [],
        points: [
          ...readOnly,
          { ...sensor, alarm: { ...sensor.alarm, armingSwitch: false } },
        ],
      },
    );
    assert.equal(withdrawn.status, 200, await withdrawn.clone().text());
    assert.equal(await enable(6, true), 400, '全部對象無效不可啟用');
    console.log(
      'PASS: schedules / partly invalid schedule can be enabled again, fully invalid cannot',
    );
    assert.equal((await send('DELETE', schedule + '?revision=6')).status, 204);

    assert.equal(
      (await send('DELETE', '/api/equipment/' + equipment)).status,
      204,
    );
  } finally {
    await slave.close();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'equipment-control-points',
  seconds: 20,
  needs: ['site-configuration'],
  order: 240,
  run: async ({ url, administrator, client }) => {
    await verifyEquipmentPointControl(client, url, administrator);
  },
};
