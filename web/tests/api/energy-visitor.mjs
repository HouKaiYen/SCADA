import { energyContext } from './energy-context.mjs';

// 免登入訪客：能源子系統開放時可查看能源內容，個人偏好與寫入不開放。排在免登入查看情境之後，避免影響其稽核檢查。
async function verifyEnergyVisitor(client, url, administrator) {
  const { send, status, ok, read, addEquipment, cleanup } = await energyContext(client, url, administrator);
  const virtualId = crypto.randomUUID();
  let original;
  let opened;
  const publish = (revision, subsystems, networks) =>
    send('PUT', '/api/site/public-view', { revision, subsystems, networks });
  try {
    const meter = await addEquipment('EV 電表');
    await ok(await send('PUT', `/api/virtual-meters/${virtualId}`, { revision: 0, name: 'EV 全部', memberIds: [meter] }));
    original = await read('/api/site/public-view');
    opened = await ok(await publish(original.revision, ['energy'], [{ network: '192.168.1.0/24', excluded: false }]));
    for (const path of [`/api/meters/${meter}`, `/api/meters/${meter}/history?range=day`,
      `/api/virtual-meters/${virtualId}`, `/api/virtual-meters/${virtualId}/history?range=day`,
      '/api/meters', '/api/virtual-meters', '/api/meter-usages?kind=electric&range=day',
      '/api/billing-usages/electric', '/api/meter-period-usages?kind=electric&from=2025-03-01&to=2025-03-03', '/api/tariff-settings/electric', '/api/meter-sampling-defaults',
      '/api/meter-card-orders/electric'])
      await status(200, await send('GET', path, undefined, ''));
    await status(401, await send('GET', '/api/meter-comparisons/electric', undefined, ''));
    await status(401, await send('PUT', '/api/meter-card-orders/electric', { revision: 0, equipmentIds: [] }, ''));
    console.log('PASS: 訪客可查看開放的能源內容，偏好與寫入不開放');
  } finally {
    if (opened) await publish(opened.revision, original.subsystems, original.networks);
    await client.query('DELETE FROM scada_virtual_meters WHERE id = $1', [virtualId]).catch(() => {});
    await cleanup();
  }
}

export const scenario = {
  name: 'energy-visitor',
  order: 1060,
  run: ({ client, url, administrator }) => verifyEnergyVisitor(client, url, administrator),
};
