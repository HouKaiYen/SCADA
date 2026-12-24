import assert from 'node:assert/strict';

export async function verifyDemandConfiguration(database, url, admin, viewer) {
  const base = url + '/api/energy/demand/simulation';
  const request = (path, method, body, cookie = admin) => fetch(base + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const stages = [100, 200, 300].map(shedAbove => ({
    shedAbove, restoreAtOrBelow: shedAbove - 10, delaySeconds: 0, devices: [crypto.randomUUID()],
  }));
  const readings = [{ at: '2026-01-01T00:00:00Z', kilowatts: 310 }];
  const configure = (body, cookie) => request('/configuration', 'PUT', body, cookie);
  const run = async () => {
    const response = await request('/runs', 'POST', { readings });
    assert.equal(response.status, 201);
    return (await response.json()).id;
  };
  const snapshot = async id => (await (await request('/runs/' + id, 'GET')).json()).replay;
  const configuration = async () => (await (await request('/configuration', 'GET')).json());
  const commands = async () => (await database.query('SELECT count(*) FROM scada_equipment_control_audit')).rows[0].count;
  const originalCommands = await commands();
  assert.deepEqual(await configuration(), { enabled: false, stageCount: 3, stages: [] });
  assert.equal((await configure({ enabled: true, stages })).status, 200);
  const original = await run();
  const revised = stages.slice(0, 2).map(stage => ({ ...stage, devices: [crypto.randomUUID()] }));
  assert.equal((await configure({ enabled: true, stageCount: 2, stages: revised })).status, 200);
  assert.equal((await configure({ enabled: true, stages }, viewer)).status, 403);
  assert.equal((await configure({ enabled: true, stageCount: 2, stages })).status, 400);
  assert.deepEqual((await configuration()).stages, revised);
  const current = await snapshot(await run());
  assert.deepEqual(current.events.map(event => event.feedback[0].deviceId), revised.map(stage => stage.devices[0]));
  const old = await snapshot(original);
  assert.equal(old.stageCount, 3);
  assert.deepEqual(old.events.map(event => event.feedback[0].deviceId), stages.map(stage => stage.devices[0]));
  assert.equal((await configure({ enabled: false, stageCount: 2, stages: revised })).status, 200);
  assert.equal((await request('/runs', 'POST', { readings })).status, 400);
  assert.equal(await commands(), originalCommands);
  console.log('PASS: demand configuration / engineering access, stage removal and historical snapshots');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'demand-configuration',
  order: 50,
  run: async ({ url, administrator, client, camera, shared }) => {
    await verifyDemandConfiguration(client, url, administrator, shared.cameraViewer);
  },
};
