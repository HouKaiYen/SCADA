import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';

// 規格 meter-history-sampling、utility-tariff-analysis、energy-usage-analysis：案場設定與使用者偏好。
async function verifyEnergySettings(client, url, administrator) {
  const { send, status, ok, read, addEquipment, removeEquipment, createUser, cleanup } =
    await energyContext(client, url, administrator);
  const virtualId = crypto.randomUUID();
  try {
    const meterA = await addEquipment('ES 電表 A');
    const meterB = await addEquipment('ES 電表 B');
    const water = await addEquipment('ES 水表');
    await ok(await send('PUT', `/api/meters/${water}`, { revision: 0, kind: 'water', points: [] }));

    // 歷史儲存預設：電表與水表共用一組
    const defaults = await read('/api/meter-sampling-defaults');
    assert.deepEqual(defaults, { revision: 0, periodSec: 60, changeBy: 0 });
    for (const broken of [{ periodSec: 3 }, { periodSec: 86401 }, { changeBy: -1 }])
      await status(400, await send('PUT', '/api/meter-sampling-defaults',
        { revision: 0, periodSec: 30, changeBy: 2, ...broken }));
    const sampling = { revision: 0, periodSec: 30, changeBy: 2 };
    assert.deepEqual(await ok(await send('PUT', '/api/meter-sampling-defaults', sampling)),
      { revision: 1, periodSec: 30, changeBy: 2 });
    await status(409, await send('PUT', '/api/meter-sampling-defaults', sampling));

    // 計費表、水表口徑與顯示方案
    await ok(await send('PUT', `/api/virtual-meters/${virtualId}`,
      { revision: 0, name: '全部', memberIds: [meterA, meterB] }));
    const electric = await read('/api/tariff-settings/electric');
    assert.deepEqual([electric.revision, electric.billingId, electric.effectiveBillingId, electric.caliber],
      [0, null, virtualId, null]);
    assert.deepEqual(electric.shownPlanIds, ['high-two', 'high-three']);
    const waterSettings = await read('/api/tariff-settings/water');
    assert.deepEqual([waterSettings.effectiveBillingId, waterSettings.caliber, waterSettings.shownPlanIds],
      [water, 50, ['twc']]);
    for (const [kind, broken] of [
      ['electric', { billingId: water }], ['electric', { shownPlanIds: ['twc'] }], ['electric', { caliber: 50 }],
      ['water', { billingId: virtualId }], ['water', { caliber: 60 }],
    ]) await status(400, await send('PUT', `/api/tariff-settings/${kind}`,
      { revision: 0, shownPlanIds: [], ...(kind === 'water' ? { caliber: 50 } : {}), ...broken }));
    await status(400, await send('GET', '/api/tariff-settings/gas'));
    const tariff = { revision: 0, billingId: meterB, shownPlanIds: ['lamp-flat'] };
    const savedTariff = await ok(await send('PUT', '/api/tariff-settings/electric', tariff));
    assert.deepEqual([savedTariff.revision, savedTariff.billingId, savedTariff.effectiveBillingId], [1, meterB, meterB]);
    await status(409, await send('PUT', '/api/tariff-settings/electric', tariff));
    const bigger = await ok(await send('PUT', '/api/tariff-settings/water',
      { revision: 0, caliber: 75, shownPlanIds: ['tpe', 'twc'] }));
    assert.deepEqual([bigger.caliber, bigger.shownPlanIds], [75, ['twc', 'tpe']]);
    await ok(await send('PUT', '/api/tariff-settings/electric',
      { revision: 1, billingId: virtualId, shownPlanIds: [] }));
    assert.equal((await read('/api/tariff-settings/electric')).billingId, virtualId);

    // 卡片排列順序
    assert.deepEqual(await read('/api/meter-card-orders/electric'), { revision: 0, equipmentIds: [] });
    const order = { revision: 0, equipmentIds: [meterB, meterA] };
    assert.deepEqual(await ok(await send('PUT', '/api/meter-card-orders/electric', order)),
      { revision: 1, equipmentIds: [meterB, meterA] });
    await status(409, await send('PUT', '/api/meter-card-orders/electric', order));
    for (const equipmentIds of [[water], [meterA, meterA]])
      await status(400, await send('PUT', '/api/meter-card-orders/electric', { revision: 1, equipmentIds }));

    // 比較對象與總表：跟著帳號、依電表水表分開
    const first = await createUser('es-first', [{ id: 'energy', actions: ['view'] }]);
    const second = await createUser('es-second', [{ id: 'energy', actions: ['view'] }]);
    const outsider = await createUser('es-outsider', [{ id: 'lighting', actions: ['view'] }]);
    const path = '/api/meter-comparisons/electric';
    assert.deepEqual(await read(path, first), { subjectIds: null, totalId: null });
    const choice = { subjectIds: [virtualId, meterA], totalId: virtualId };
    assert.deepEqual(await ok(await send('PUT', path, choice, first)), choice);
    assert.deepEqual(await read(path, second), { subjectIds: null, totalId: null });
    assert.deepEqual(await read('/api/meter-comparisons/water', first), { subjectIds: null, totalId: null });
    await ok(await send('PUT', path, { subjectIds: [], totalId: null }, second));
    assert.deepEqual(await read(path, second), { subjectIds: [], totalId: null });
    assert.deepEqual(await read(path, first), choice);
    for (const broken of [{ subjectIds: [water] }, { totalId: crypto.randomUUID() }, { subjectIds: null }])
      await status(400, await send('PUT', path, { ...choice, ...broken }, first));

    // 權限
    for (const target of ['/api/meter-sampling-defaults', '/api/tariff-settings/electric',
      '/api/meter-card-orders/electric', path]) {
      await status(200, await send('GET', target, undefined, first));
      await status(403, await send('GET', target, undefined, outsider));
      await status(401, await send('GET', target, undefined, ''));
    }
    await status(403, await send('PUT', path, choice, outsider));
    await status(403, await send('PUT', '/api/meter-sampling-defaults', { ...sampling, revision: 1 }, first));
    await status(403, await send('PUT', '/api/tariff-settings/electric', { ...tariff, revision: 2 }, first));
    await status(403, await send('PUT', '/api/meter-card-orders/electric', { ...order, revision: 1 }, first));

    // 稽核：工程設定要記，使用者偏好不記
    const audited = await client.query(
      `SELECT DISTINCT "Operation" AS operation FROM scada_audit_events WHERE "Operation" LIKE 'energy.%'`);
    const operations = audited.rows.map(row => row.operation);
    for (const name of ['energy.sampling-defaults', 'energy.tariff-settings', 'energy.card-order'])
      assert.ok(operations.includes(name), name);
    assert.ok(!operations.some(name => name.includes('comparison')));

    // 刪除設備時順序、計費表與比較對象一併移除
    await removeEquipment(meterA);
    assert.deepEqual((await read('/api/meter-card-orders/electric')).equipmentIds, [meterB]);
    assert.deepEqual((await read(path, first)).subjectIds, [virtualId]);
    await status(204, await send('DELETE', `/api/virtual-meters/${virtualId}?revision=1`));
    assert.equal((await read('/api/tariff-settings/electric')).billingId, null);
    assert.deepEqual(await read(path, first), { subjectIds: [], totalId: null });

    console.log('PASS: 能源案場設定與使用者偏好');
  } finally {
    await client.query('DELETE FROM scada_virtual_meters WHERE id = $1', [virtualId]).catch(() => {});
    await client.query('DELETE FROM scada_meter_sampling_defaults').catch(() => {});
    await client.query('DELETE FROM scada_tariff_settings').catch(() => {});
    await client.query('DELETE FROM scada_meter_card_orders').catch(() => {});
    await cleanup();
  }
}

export const scenario = {
  name: 'energy-settings',
  order: 401,
  run: ({ client, url, administrator }) => verifyEnergySettings(client, url, administrator),
};
