import assert from 'node:assert/strict';
import { energyContext } from './energy-context.mjs';

// 規格 utility-tariff-analysis：費率版本維護。
// 每項為 [夏月, 非夏月]；三段式非夏月沒有尖峰。
const seasonal = rows => Object.fromEntries(Object.entries(rows).flatMap(([name, amounts]) =>
  amounts.map((amount, index) => [`${name}.${['summer', 'other'][index]}`, amount])));
const built = {
  'lamp-home': seasonal({
    tier1: [1.78, 1.78], tier2: [2.55, 2.26], tier3: [3.8, 3.13], tier4: [5.14, 4.24], tier5: [6.44, 5.27],
    tier6: [8.86, 7.03],
  }),
  'lamp-flat': seasonal({
    tier1: [2.71, 2.28], tier2: [3.76, 3.1], tier3: [4.46, 3.61], tier4: [7.08, 5.56], tier5: [7.43, 5.83],
  }),
  'lamp-two': seasonal({
    basic: [75, 75], peak: [5.16, 4.93], off: [2.06, 1.99], extra: [1.04, 1.04],
  }),
  'lamp-three': seasonal({
    basic: [75, 75], peak: [7.13], half: [4.69, 4.48], off: [2.06, 1.99], extra: [1.04, 1.04],
  }),
  'lamp-std-two': seasonal({
    basic: [236.2, 173.2], basicOff: [47.2, 34.6], household: [262.5, 262.5], peak: [5.54, 5.39],
    sat: [2.76, 2.65], off: [2.27, 2.15],
  }),
  'lamp-std-three': seasonal({
    basic: [236.2, 173.2], basicHalf: [173.2, 173.2], basicOff: [47.2, 34.6], household: [262.5, 262.5],
    peak: [8.12], half: [5.02, 4.86], sat: [2.5, 2.4], off: [2.23, 2.12],
  }),
  'low-flat': seasonal({
    basic: [236.2, 173.2], energy: [4.08, 3.87],
  }),
  'low-two': seasonal({
    basic: [236.2, 173.2], basicOff: [47.2, 34.6], household: [262.5, 262.5], peak: [5.54, 5.39],
    sat: [2.76, 2.65], off: [2.27, 2.15],
  }),
  'low-three': seasonal({
    basic: [236.2, 173.2], basicHalf: [173.2, 173.2], basicOff: [47.2, 34.6], household: [262.5, 262.5],
    peak: [8.12], half: [5.02, 4.86], sat: [2.5, 2.4], off: [2.23, 2.12],
  }),
  'high-two': seasonal({
    basic: [223.6, 166.9], basicOff: [44.7, 33.3], peak: [6.75, 6.37], sat: [2.77, 2.54], off: [2.71, 2.46],
  }),
  'high-three': seasonal({
    basic: [223.6, 166.9], basicHalf: [166.9, 166.9], basicOff: [44.7, 33.3], peak: [9.39], half: [5.85, 5.47],
    sat: [2.6, 2.41], off: [2.53, 2.32],
  }),
  'ehv-two': seasonal({
    basic: [217.3, 160.6], basicOff: [43.4, 32.1], peak: [6.17, 5.79], sat: [2.73, 2.48], off: [2.55, 2.28],
  }),
  'ehv-three': seasonal({
    basic: [217.3, 160.6], basicHalf: [160.6, 160.6], basicOff: [43.4, 32.1], peak: [8.69], half: [5.38, 5.03],
    sat: [2.5, 2.31], off: [2.4, 2.18],
  }),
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
    // 內建費率：每個方案一個版本，電費與水費皆為公告金額
    const plans = await read('/api/tariff-plans');
    assert.deepEqual(plans.map(item => item.id), Object.keys(built));
    for (const item of plans) {
      assert.equal(item.revision, 0, item.id);
      assert.deepEqual(item.versions.map(version => version.effectiveFrom), ['2000-01-01'], item.id);
      assert.deepEqual(item.versions[0].rates, built[item.id], item.id);
    }
    // 退回沒有這些單價項目或方案的舊設定版本時，以內建公告費率補上
    await client.query(`DELETE FROM scada_tariff_rates WHERE item = 'tier5' AND version_id IN
      (SELECT id FROM scada_tariff_rate_versions WHERE plan_id = 'tpe')`);
    assert.equal((await plan('tpe')).versions[0].rates.tier5, 20);
    await client.query(`INSERT INTO scada_tariff_rates (version_id, item, amount)
      SELECT id, 'tier5', 20 FROM scada_tariff_rate_versions WHERE plan_id = 'tpe'`);
    await client.query(`DELETE FROM scada_tariff_rate_versions WHERE plan_id = 'ehv-two'`);
    await client.query(`DELETE FROM scada_tariff_rate_plans WHERE plan_id = 'ehv-two'`);
    const restored = await plan('ehv-two');
    assert.deepEqual([restored.revision, restored.versions[0].effectiveFrom, restored.versions[0].rates],
      [0, '2000-01-01', built['ehv-two']]);
    const repaired = await ok(await send('PUT',
      `/api/tariff-plans/ehv-two/rate-versions/${restored.versions[0].id}`,
      { revision: 0, effectiveFrom: '2000-01-01', rates: { ...built['ehv-two'], 'peak.summer': 6.2 } }));
    assert.deepEqual([repaired.revision, repaired.versions.length, repaired.versions[0].rates['peak.summer']],
      [1, 1, 6.2]);
    await client.query(`UPDATE scada_tariff_rates SET amount = 6.17 WHERE item = 'peak.summer' AND version_id IN
      (SELECT id FROM scada_tariff_rate_versions WHERE plan_id = 'ehv-two')`);
    await client.query(`UPDATE scada_tariff_rate_plans SET revision = 0 WHERE plan_id = 'ehv-two'`);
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
    assert.equal((await read('/api/tariff-plans', viewer)).length, Object.keys(built).length);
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
