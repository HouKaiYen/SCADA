import assert from 'node:assert/strict';
import { roleBody } from './role-fixtures.mjs';

const password = 'EnergyMeter2026!';
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * 能源情境共用：啟用能源子系統、建立設備與帳號，cleanup 只移除自己建立的資料。
 */
export async function energyContext(client, url, administrator) {
  const send = (method, path, body, cookie = administrator) => fetch(url + path, {
    method, headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const status = async (expected, response) => {
    assert.equal(response.status, expected, await response.clone().text());
    return response;
  };
  const ok = async (response, expected = 200) => (await status(expected, response)).json();
  const read = async (path, cookie = administrator) => ok(await send('GET', path, undefined, cookie));
  const signIn = async account => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const response = await send('POST', '/api/sessions', account, '');
      if (response.status !== 429) {
        await status(204, response);
        return response.headers.get('set-cookie').split(';')[0];
      }
      await sleep(2000);
    }
    return assert.fail('登入次數限制');
  };
  const equipment = [];
  const users = [];
  const restores = [];
  /** 啟用子系統；清理時還原成原本的狀態（原本沒有的移除）。 */
  const enableSubsystem = async id => {
    const { rows: [before] } = await client.query('SELECT enabled FROM scada_site_subsystems WHERE id = $1', [id]);
    await client.query(`INSERT INTO scada_site_subsystems (id, enabled, sort_order) VALUES ($1, true, 0)
      ON CONFLICT (id) DO UPDATE SET enabled = true`, [id]);
    restores.push(() => before
      ? client.query('UPDATE scada_site_subsystems SET enabled = $2 WHERE id = $1', [id, before.enabled])
      : client.query('DELETE FROM scada_site_subsystems WHERE id = $1', [id]));
  };
  await enableSubsystem('energy');

  const addEquipment = async (name, subsystemId = 'energy') => {
    const id = crypto.randomUUID();
    await status(201, await send('POST', '/api/equipment', { id, name, subsystemId }));
    equipment.push(id);
    return id;
  };
  const removeEquipment = async id => {
    await status(204, await send('DELETE', `/api/equipment/${id}`));
    equipment.splice(equipment.indexOf(id), 1);
  };
  const createUser = async (username, subsystems) => {
    await status(200, await send('PUT', `/api/roles/${username}-role`, roleBody(username, { subsystems })));
    await status(201, await send('POST', '/api/accounts', { username, password, role: 'viewer' }));
    users.push(username);
    await status(200, await send('PUT', `/api/accounts/${username}/role`, { roleId: username + '-role' }));
    return signIn({ username, password });
  };
  const cleanup = async () => {
    for (const id of equipment) await send('DELETE', `/api/equipment/${id}`);
    for (const username of users) {
      await send('DELETE', `/api/accounts/${username}`);
      await send('DELETE', `/api/roles/${username}-role`);
    }
    for (const restore of restores.reverse()) await restore();
  };
  return { send, status, ok, read, addEquipment, removeEquipment, createUser, enableSubsystem, cleanup };
}
