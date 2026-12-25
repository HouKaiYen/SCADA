import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';
import { roleBody } from './role-fixtures.mjs';

// 規格 energy-management「可配置卸載與復歸模擬」：共用門檻、各階段設定、遷移後的歷史批次與重播。
export async function verifyDemandConfiguration(client, url, administrator) {
  const { send, status, ok, read, addEquipment, createUser, cleanup } =
    await energyContext(client, url, administrator);
  const root = '/api/energy/demand-shedding';
  const virtualMeter = crypto.randomUUID();
  const runs = [];
  try {
    const meter = await addEquipment('DS 電表');
    const water = await addEquipment('DS 水表');
    await ok(await send('PUT', `/api/meters/${water}`, { revision: 0, kind: 'water', points: [] }));
    const devices = [];
    for (const number of [1, 2, 3, 4]) devices.push(await addEquipment(`DS 空調 ${number}`));
    await ok(await send('PUT', `/api/virtual-meters/${virtualMeter}`,
      { revision: 0, name: 'DS 總表', memberIds: [meter] }));
    const viewer = await createUser('ds-viewer', [{ id: 'energy', actions: ['view'] }]);
    const commands = async () =>
      (await client.query('SELECT count(*) FROM scada_equipment_control_audit')).rows[0].count;
    const originalCommands = await commands();

    // 未設定：停用、三階段
    const initial = await read(`${root}/settings`);
    assert.deepEqual([initial.revision, initial.enabled, initial.stageCount, initial.sourceId, initial.needsReview],
      [0, false, 3, null, false]);
    assert.deepEqual(initial.stages.map(stage => stage.deviceIds), [[], [], []]);

    const stage = (deviceIds, estimatedKw, alarmLevel = '一般') =>
      ({ deviceIds, estimatedKw, alarmLevel, alarmText: '需量過高' });
    const settings = {
      revision: 0, enabled: true, stageCount: 3, sourceId: virtualMeter, contractKw: 500,
      thresholdKw: 450, delaySec: 60, restoreBelowKw: 400, restoreDelaySec: 300,
      stages: [stage([devices[0]], 30, '提示'), stage([devices[1]], 40), stage([devices[2]], 50, '重大')],
    };
    const save = (body, cookie) => send('PUT', `${root}/settings`, body, cookie);

    // 檢查規則：拒絕時指出欄位
    for (const [broken, field] of [
      [{ thresholdKw: 600 }, 'thresholdKw'], [{ contractKw: 0 }, 'contractKw'], [{ restoreBelowKw: 450 }, 'restoreBelowKw'],
      [{ delaySec: 59 }, 'delaySec'], [{ restoreDelaySec: null }, 'restoreDelaySec'], [{ sourceId: null }, 'sourceId'],
      [{ sourceId: water }, 'sourceId'], [{ sourceId: crypto.randomUUID() }, 'sourceId'], [{ stageCount: 4 }, 'stageCount'],
      [{ stages: [stage([], 30), stage([devices[1]], 40), stage([devices[2]], 50)] }, 'stages[0].deviceIds'],
      [{ stages: [stage([devices[0]], 30), stage([devices[0]], 40), stage([devices[2]], 50)] }, 'stages[1].deviceIds'],
      [{ stages: [stage([crypto.randomUUID()], 30), stage([devices[1]], 40), stage([devices[2]], 50)] }, 'stages[0].deviceIds'],
      [{ stages: [stage([devices[0]], -1), stage([devices[1]], 40), stage([devices[2]], 50)] }, 'stages[0].estimatedKw'],
      [{ stages: [stage([devices[0]], 30), { ...stage([devices[1]], 40), alarmText: ' ' }, stage([devices[2]], 50)] },
        'stages[1].alarmText'],
      [{ stages: [stage([devices[0]], 30), stage([devices[1]], 40, '緊急'), stage([devices[2]], 50)] }, 'stages[1].alarmLevel'],
    ]) {
      const rejected = await ok(await save({ ...settings, ...broken }), 400);
      assert.ok(rejected.errors[field], `${field}: ${JSON.stringify(rejected.errors)}`);
    }
    await status(403, await save(settings, viewer));
    await status(401, await save(settings, ''));

    let saved = await ok(await save(settings));
    assert.deepEqual([saved.revision, saved.enabled, saved.sourceId], [1, true, virtualMeter]);
    await status(409, await save(settings));

    // 重播與實際執行同一份計算：卸完回到門檻以下就停止
    const at = minute => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
    const series = values => values.map((kilowatts, minute) => ({ at: at(minute), kilowatts }));
    const replay = async body => (await ok(await send('POST', `${root}/previews`, body))).events
      .map(event => `${event.direction}${event.stage}`);
    assert.deepEqual(await replay({ readings: series(Array(6).fill(470)) }), ['shed1']);
    assert.deepEqual(await replay({ readings: series(Array(6).fill(520)) }), ['shed1', 'shed2']);
    assert.deepEqual(await replay({ readings: series([...Array(6).fill(700), ...Array(20).fill(300)]) }),
      ['shed1', 'shed2', 'shed3', 'restore3', 'restore2', 'restore1']);
    // 尚未儲存的新設定也能試算
    assert.deepEqual(await replay({ settings: { ...settings, thresholdKw: 480 }, readings: series(Array(6).fill(470)) }), []);
    await status(400, await send('POST', `${root}/previews`,
      { settings: { ...settings, thresholdKw: 600 }, readings: series([1]) }));
    await status(400, await send('POST', `${root}/previews`, { readings: [] }));
    await status(401, await send('POST', `${root}/previews`, { readings: series([1]) }, ''));
    for (const path of ['/api/energy/demand/simulation/configuration', '/api/energy/demand/simulation/runs',
      '/api/energy/demand/simulation-previews']) {
      const response = await send(path.endsWith('previews') ? 'POST' : 'GET', path, path.endsWith('previews') ? {} : undefined);
      assert.ok([404, 405].includes(response.status), `舊路徑應已移除：${path} 實際 ${response.status}`);
    }

    // 保存的批次記下當時的設定
    const run = async () => {
      const response = await send('POST', `${root}/runs`, { readings: series(Array(6).fill(700)) });
      const summary = await ok(response, 201);
      assert.equal(response.headers.get('location'), `${root}/runs/${summary.id}`);
      runs.push(summary.id);
      return summary.id;
    };
    const original = await run();
    await status(401, await send('GET', `${root}/runs/${original}`, undefined, ''));

    // 三階段改兩階段保留第三階段；把隱藏階段的設備移到第一階段後，不再留在第三階段
    saved = await ok(await save({ ...settings, revision: 1, stageCount: 2,
      stages: [stage([devices[3]], 30), stage([devices[1]], 40)] }));
    assert.deepEqual([saved.stageCount, saved.stages.map(item => item.deviceIds)],
      [2, [[devices[3]], [devices[1]], [devices[2]]]]);
    assert.equal(saved.stages[2].estimatedKw, 50);
    assert.deepEqual(await replay({ readings: series(Array(8).fill(700)) }), ['shed1', 'shed2']);
    saved = await ok(await save({ ...settings, revision: 2, stageCount: 2,
      stages: [stage([devices[2]], 30), stage([devices[1]], 40)] }));
    assert.deepEqual(saved.stages.map(item => item.deviceIds), [[devices[2]], [devices[1]], []]);

    const snapshot = (await read(`${root}/runs/${original}`)).replay;
    assert.equal(snapshot.stageCount, 3);
    assert.equal(snapshot.limits.thresholdKw, 450);
    assert.deepEqual(snapshot.events.map(event => event.feedback[0].deviceId), devices.slice(0, 3));
    assert.ok((await read(`${root}/runs`)).some(item => item.id === original));

    // 舊版保存的批次不改寫、仍讀得到
    const legacy = crypto.randomUUID();
    runs.push(legacy);
    await client.query(`INSERT INTO scada_demand_simulation_runs ("Id", "CreatedAt", "StageCount", "ReplayJson")
      VALUES ($1, now(), 2, $2)`, [legacy, JSON.stringify({
      StageCount: 2,
      Stages: [100, 120].map(shed => ({ ShedAbove: shed, RestoreAtOrBelow: shed - 10, Delay: '00:00:00', Devices: [devices[0]] })),
      Readings: [{ At: '2026-01-01T00:00:00+00:00', Kilowatts: 130 }],
      Events: [{ Stage: 1, Direction: 'shed', At: '2026-01-01T00:00:00+00:00', Kilowatts: 130, Devices: [devices[0]] }],
    })]);
    const old = (await read(`${root}/runs/${legacy}`)).replay;
    assert.deepEqual([old.stages[0].shedAbove, old.limits, old.events[0].feedback[0].isShed], [100, null, true]);

    // 停用時保留設定、不檢查必填；重播需附設定
    saved = await ok(await save({ ...settings, revision: 3, enabled: false, contractKw: null, stages: [
      stage([], null), stage([], null), stage([], null)] }));
    assert.equal(saved.enabled, false);
    await status(400, await send('POST', `${root}/previews`, { readings: series([1]) }));

    // 被需量卸載當作來源的虛擬電表不可刪除（停用中也一樣），並說明原因
    const inUse = await ok(await send('DELETE', `/api/virtual-meters/${virtualMeter}?revision=1`), 409);
    assert.equal(inUse.code, 'inUse', JSON.stringify(inUse));
    assert.match(inUse.detail ?? inUse.title, /需量卸載/);

    // 實體電表當作來源時也不可刪除；改用其他來源後才能刪
    saved = await ok(await save({ ...settings, revision: 4, sourceId: meter }));
    const meterInUse = await ok(await send('DELETE', `/api/equipment/${meter}`), 409);
    assert.equal(meterInUse.code, 'inUse', JSON.stringify(meterInUse));
    assert.match(meterInUse.detail ?? meterInUse.title, /需量卸載/);
    assert.equal((await read(`${root}/settings`)).sourceId, meter);

    // 「開關需量卸載連動」只能啟用與停用
    const toggle = (body, cookie) => send('PATCH', `${root}/settings`, body, cookie);
    const switcher = await createUser('ds-switcher', [{ id: 'energy', actions: ['view'] }]);
    await status(403, await toggle({ revision: 5, enabled: false }, switcher));
    await status(200, await send('PUT', '/api/roles/ds-switcher-role', roleBody('ds-switcher',
      { subsystems: [{ id: 'energy', actions: ['view'] }], switches: ['loadSheddingSwitch'] })));
    await status(403, await toggle({ revision: 5, enabled: false }, viewer));
    await status(401, await toggle({ revision: 5, enabled: false }, ''));
    await status(400, await toggle({ revision: 5 }, switcher));
    await status(409, await toggle({ revision: 4, enabled: false }, switcher));
    saved = await ok(await toggle({ revision: 5, enabled: false }, switcher));
    assert.deepEqual([saved.revision, saved.enabled, saved.thresholdKw], [6, false, 450]);
    await status(403, await save({ ...settings, revision: 6 }, switcher));
    // 待確認的舊設定要先由工程人員儲存過才能啟用
    await client.query('UPDATE scada_demand_shedding_settings SET needs_review = true');
    await status(400, await toggle({ revision: 6, enabled: true }, switcher));
    await client.query('UPDATE scada_demand_shedding_settings SET needs_review = false, contract_kw = NULL');
    assert.ok((await ok(await toggle({ revision: 6, enabled: true }, switcher), 400)).errors.contractKw);
    await client.query('UPDATE scada_demand_shedding_settings SET contract_kw = 500');
    saved = await ok(await toggle({ revision: 6, enabled: true }, switcher));
    assert.deepEqual([saved.revision, saved.enabled], [7, true]);
    for (const operation of ['enable', 'disable']) {
      const { rows: [entry] } = await client.query(
        'SELECT count(*)::int AS count FROM scada_audit_events WHERE "Operation" = $1', [`energy.demand-shedding-${operation}`]);
      assert.ok(entry.count >= 1, operation);
    }

    // 儲存與重播都不對設備下命令，儲存記入設定變更
    assert.equal(await commands(), originalCommands);
    const audited = await client.query(
      `SELECT count(*)::int AS count FROM scada_audit_events WHERE "Operation" = 'energy.demand-shedding-settings'`);
    assert.ok(audited.rows[0].count >= 4);
    console.log('PASS: demand configuration / shared limits, stage rules, replay and historical snapshots');
  } finally {
    await client.query('DELETE FROM scada_demand_shedding_settings; DELETE FROM scada_demand_shedding_stages');
    await client.query('DELETE FROM scada_demand_simulation_runs WHERE "Id" = ANY($1::uuid[])', [runs]);
    await send('DELETE', `/api/virtual-meters/${virtualMeter}?revision=1`);
    await cleanup();
  }
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'demand-configuration',
  order: 410,
  run: async ({ url, administrator, client }) => {
    await verifyDemandConfiguration(client, url, administrator);
  },
};
