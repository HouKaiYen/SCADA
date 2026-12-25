import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';

// 規格 utility-tariff-analysis：費率版本維護。
const built = {
  'lamp-flat': {
    'basic.summer': 0, 'basic.other': 0,
    'tier1.summer': 3.16, 'tier1.other': 2.71, 'tier2.summer': 4.07, 'tier2.other': 3.41,
    'tier3.summer': 5.43, 'tier3.other': 4.52, 'tier4.summer': 7.33, 'tier4.other': 6.11,
  },
  'lamp-two': {
    'basic.summer': 75, 'basic.other': 75, 'peak.summer': 5.16, 'peak.other': 4.93,
    'off.summer': 2.06, 'off.other': 1.99,
  },
  'lamp-three': {
    'basic.summer': 75, 'basic.other': 75, 'peak.summer': 7.13, 'half.summer': 4.69, 'half.other': 4.48,
    'off.summer': 2.06, 'off.other': 1.99,
  },
  'low-flat': { 'basic.summer': 236.2, 'basic.other': 173.2, 'energy.summer': 4.08, 'energy.other': 3.85 },
  'low-two': {
    'basic.summer': 236.2, 'basic.other': 173.2, 'peak.summer': 5.05, 'peak.other': 4.82,
    'off.summer': 2.18, 'off.other': 2.07,
  },
  'high-two': {
    'basic.summer': 223.6, 'basic.other': 166.9, 'peak.summer': 6.75, 'peak.other': 6.37,
    'off.summer': 2.71, 'off.other': 2.46,
  },
  'high-three': {
    'basic.summer': 223.6, 'basic.other': 166.9, 'peak.summer': 9.39, 'half.summer': 5.85, 'half.other': 5.47,
    'off.summer': 2.53, 'off.other': 2.32,
  },
  twc: {
    tier1: 7.35, tier2: 9.45, tier3: 11.55, tier4: 12.075,
    'basic.13': 17.85, 'basic.20': 35.7, 'basic.25': 66.15, 'basic.40': 196.35, 'basic.50': 357, 'basic.75': 963.9,
    'basic.100': 1909.95, 'basic.150': 5301.45, 'levy.conservation': 5, 'levy.sewage': 5,
  },
  tpe: {
    tier1: 5, tier2: 6.7, tier3: 8.5, tier4: 14, tier5: 20,
    'basic.13': 17, 'basic.20': 68, 'basic.25': 126, 'basic.40': 374, 'basic.50': 680, 'basic.75': 1836,
    'basic.100': 3638, 'basic.150': 10098, 'levy.conservation': 0.5, 'levy.sewage': 5,
  },
};

async function verifyTariffRates(client, url, administrator) {
  const { send, status, ok, read, createUser, cleanup } = await energyContext(client, url, administrator);
  const plan = async id => (await read('/api/tariff-plans')).find(item => item.id === id);
  const path = '/api/tariff-plans/high-two/rate-versions';
  const added = [];
  try {
    // 內建費率：每個方案一個版本，水費為公告金額，電費為示範費率
    const plans = await read('/api/tariff-plans');
    assert.deepEqual(plans.map(item => item.id), Object.keys(built));
    for (const item of plans) {
      assert.equal(item.revision, 0, item.id);
      assert.deepEqual(item.versions.map(version => version.effectiveFrom), ['2000-01-01'], item.id);
      assert.deepEqual(item.versions[0].rates, built[item.id], item.id);
    }
    // 退回沒有第五段的舊設定版本時，第五段沿用前一段單價
    await client.query(`DELETE FROM scada_tariff_rates WHERE item = 'tier5'`);
    assert.equal((await plan('tpe')).versions[0].rates.tier5, 14);
    await client.query(`INSERT INTO scada_tariff_rates (version_id, item, amount)
      SELECT id, 'tier5', 20 FROM scada_tariff_rate_versions WHERE plan_id = 'tpe'`);
    const [first] = (await plan('high-two')).versions;

    // 新增生效版本，只改一個單價
    const rates = { ...built['high-two'], 'peak.summer': 7.5 };
    const input = { revision: 0, effectiveFrom: '2027-01-01', rates };
    const created = await ok(await send('POST', path, input), 201);
    assert.equal(created.revision, 1);
    assert.deepEqual(created.versions.map(version => version.effectiveFrom), ['2000-01-01', '2027-01-01']);
    assert.deepEqual(created.versions[1].rates, rates);
    const id = created.versions[1].id;
    added.push(id);

    // 他人已修改
    await status(409, await send('POST', path, { ...input, effectiveFrom: '2027-02-01' }));
    await status(409, await send('PUT', `${path}/${id}`, input));
    await status(409, await send('DELETE', `${path}/${id}?revision=0`));

    // 一次列出全部問題
    const broken = { ...rates, 'peak.summer': -1, gas: 1 };
    delete broken['off.other'];
    const rejected = await (await status(400, await send('POST', path,
      { revision: 1, effectiveFrom: '2000-01-01', rates: broken }))).json();
    assert.deepEqual(Object.keys(rejected.errors).sort(),
      ['effectiveFrom', 'rates', 'rates.off.other', 'rates.peak.summer']);
    for (const wrong of [{ effectiveFrom: null }, { rates: null }, { effectiveFrom: '1999-12-31' },
      { rates: { ...rates, 'peak.summer': 1.23456 } }, { rates: { ...rates, 'peak.summer': 1e9 } }])
      await status(400, await send('POST', path, { ...input, revision: 1, effectiveFrom: '2027-03-01', ...wrong }));
    await status(404, await send('POST', '/api/tariff-plans/gas/rate-versions', input));
    await status(404, await send('PUT', `${path}/${crypto.randomUUID()}`, { ...input, revision: 1 }));
    await status(404, await send('DELETE', `/api/tariff-plans/low-two/rate-versions/${id}?revision=0`));

    // 修改：可改生效日期與單價，保留自己的日期不算重複
    const moved = { revision: 1, effectiveFrom: '2027-01-16', rates: { ...rates, 'basic.summer': 230 } };
    const updated = await ok(await send('PUT', `${path}/${id}`, moved));
    assert.deepEqual([updated.revision, updated.versions[1].effectiveFrom, updated.versions[1].rates['basic.summer']],
      [2, '2027-01-16', 230]);
    await ok(await send('PUT', `${path}/${id}`, { ...moved, revision: 2 }));
    await status(400, await send('PUT', `${path}/${id}`, { ...moved, revision: 3, effectiveFrom: '2000-01-01' }));

    // 權限：能看能源管理可讀取，只有工程人員可改
    const viewer = await createUser('tr-viewer', [{ id: 'energy', actions: ['view'] }]);
    const outsider = await createUser('tr-outsider', [{ id: 'lighting', actions: ['view'] }]);
    assert.equal((await read('/api/tariff-plans', viewer)).length, 9);
    await status(403, await send('GET', '/api/tariff-plans', undefined, outsider));
    await status(401, await send('GET', '/api/tariff-plans', undefined, ''));
    const before = await plan('high-two');
    await status(403, await send('POST', path, { ...input, revision: 3, effectiveFrom: '2028-01-01' }, viewer));
    await status(403, await send('PUT', `${path}/${id}`, { ...moved, revision: 3 }, viewer));
    await status(403, await send('DELETE', `${path}/${id}?revision=3`, undefined, viewer));
    assert.deepEqual(await plan('high-two'), before);

    // 刪除，且至少保留一個版本
    const remaining = await ok(await send('DELETE', `${path}/${id}?revision=3`));
    added.length = 0;
    assert.deepEqual([remaining.revision, remaining.versions.length], [4, 1]);
    const last = await (await status(400, await send('DELETE', `${path}/${first.id}?revision=4`))).json();
    assert.ok(last.errors['']);
    assert.equal((await plan('high-two')).versions.length, 1);

    const audited = await client.query(
      `SELECT DISTINCT "Operation" AS operation FROM scada_audit_events WHERE "Operation" LIKE 'energy.tariff-rate-%'`);
    assert.deepEqual(audited.rows.map(row => row.operation).sort(),
      ['energy.tariff-rate-create', 'energy.tariff-rate-delete', 'energy.tariff-rate-update']);

    console.log('PASS: 能源費率版本維護');
  } finally {
    await client.query('DELETE FROM scada_tariff_rate_versions WHERE id = ANY($1::uuid[])', [added]).catch(() => {});
    await client.query('UPDATE scada_tariff_rate_plans SET revision = 0').catch(() => {});
    await cleanup();
  }
}

export const scenario = {
  name: 'energy-tariff-rates',
  order: 404,
  run: ({ client, url, administrator }) => verifyTariffRates(client, url, administrator),
};
