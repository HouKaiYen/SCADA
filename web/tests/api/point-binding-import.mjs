import assert from 'node:assert/strict';
import { demoPoint } from './role-fixtures.mjs';

// A minimal Open XML workbook with one unknown point and inline text cells.
const workbook = Buffer.from('UEsDBBQAAAAIAAoEg13+W4ZykAAAAPAAAAALAAAAX3JlbHMvLnJlbHOMz0EOwiAQheGrkDlAp7pwYaArN92aXgDpFJoCQ4BGvL3baly4f/lefnknr+vKsbg1FdGCj0WBqzVdEYtxFHTpOFFswS+cg66l42wxabNpS3ju+wvmowGDPJpinBXkcT6BmF6J/rF5WVZDNzZ7oFh/XHwtQEw6W6oKmscn5+3BvHUteMBB4kfg8AYAAP//AwBQSwMEFAAAAAgACgSDXUhvomDJAAAA5gEAABgAAAB4bC93b3Jrc2hlZXRzL3NoZWV0MS54bWx0kc2KwzAMhF8l+N4qyaGHxTH059Jzn8AbKxuz8Q+SIHn8pSWEPdhzEGLgEzNIr4l+eUaUZgtL5EHNIvkLgMcZg+Vzyhi3sEyJghU+J/oBzoTWfaCwQN+2FwjWR2X0x3tYsUZTWhsaVKeMHt/LtVONDMrHxUd8CSmjPRstJicf5ek0iNHwtmDckVsNwS3jKOiuzhEyF9B7DbUlBCitR+L+SNxXbrS7ToWxqyvVqd37xikRllrUCDsJUqkD/PsAHK81fwAAAP//AwBQSwMEFAAAAAgACgSDXRx0/DjfAAAA9gEAABMAAABbQ29udGVudF9UeXBlc10ueG1srJGxTgMxDIZf5ZQVNS4MDKjXhbICAy9gcr5edEkcxW4Jb48utAyodGLy4N//90nevH1mkq7GkKQ3k2p+ABA3UUSxnCnVGEYuEVUslz1kdDPuCe7W63twnJSSrnTpMNvNjkY8BO2eqlISz6k3hYKY7vE7uLB6gzkH71A9Jzim4RdldSLYQqFlZPJZbmoMBi4Sls3fgNPdy5FK8QN1r1j0GSP1BmqADy7zO/Nsr5dcsORx9I4GdodISa3kQjjIRKQx2DZtRJ/O3lf4LSzQxu0/i/z0nz2gvXv7BQAA//8DAFBLAwQUAAAACAAKBINdtlSqz5YAAADxAAAAGgAAAHhsL19yZWxzL3dvcmtib29rLnhtbC5yZWxzjM8xCsMwDAXQqxgdIEo6dChJpi5ZSy5gHCUOsS1jqTS9faFDSaFDpw9/eJ/f3ihYXTmJX7OYPYYkHXjVfEEU5ylaqThT2mOYuUSrUnFZMFu32YXwVNdnLEcD+vZommHqoAxTA2Z8ZvrH5nleHV3Z3SMl/TGBDy6beCIFM9qykHbwqQTf0VR7DIB9i18P+xcAAAD//wMAUEsDBBQAAAAIAAoEg11plJMOmQAAAOQAAAAPAAAAeGwvd29ya2Jvb2sueG1sjI8xDoMwEAS/gu4BOUiRAmGqNHT5goOP2ML2WXeOwvMjQehTrTTSzmqHD8v6ZF6bLcWsBnytpUfU2VOyeuFCeUtxYUm26oXlhVqErFNPVFPEa9veMNmQ4TD08o+DlyXMdOf5nSjXQyIUbQ2c1YeiMA77gv6yyTaRgQeHXBWanU3OQAeN9MEZkMl1gOOAZw3PZ+MXAAD//wMAUEsBAhQAFAAAAAgACgSDXf5bhnKQAAAA8AAAAAsAAAAAAAAAAAAAAAAAAAAAAF9yZWxzLy5yZWxzUEsBAhQAFAAAAAgACgSDXUhvomDJAAAA5gEAABgAAAAAAAAAAAAAAAAAuQAAAHhsL3dvcmtzaGVldHMvc2hlZXQxLnhtbFBLAQIUABQAAAAIAAoEg10cdPw43wAAAPYBAAATAAAAAAAAAAAAAAAAALgBAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQAFAAAAAgACgSDXbZUqs+WAAAA8QAAABoAAAAAAAAAAAAAAAAAyAIAAHhsL19yZWxzL3dvcmtib29rLnhtbC5yZWxzUEsBAhQAFAAAAAgACgSDXWmUkw6ZAAAA5AAAAA8AAAAAAAAAAAAAAAAAlgMAAHhsL3dvcmtib29rLnhtbFBLBQYAAAAABQAFAEUBAABcBAAAAAA=', 'base64');

export async function verifyPointBindingImport(client, url, administrator) {
  const headers = { Cookie: administrator };
  const { id: pointId } = await demoPoint(client);
  const binding = url + '/api/points/' + pointId + '/binding';
  const current = async () => (await (await fetch(binding, { headers })).json()).address;
  const before = await current();
  const next = 'test,import-' + crypto.randomUUID();
  const csv = (address, expected = before) => 'pointId,expectedAddress,address\r\n'
    + `${pointId},${expected},"${address}"\r\n`;
  const upload = (content, filename = 'points.csv', session = headers) => {
    const form = new FormData();
    form.set('file', new Blob([content]), filename);
    return fetch(url + '/api/point-binding-imports', { method: 'POST', headers: session, body: form });
  };
  const apply = (id, session = headers, status = 'applied') => fetch(url + '/api/point-binding-imports/' + id, {
    method: 'PATCH', headers: { ...session, 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
  });
  const create = async content => (await upload(content)).json();
  for (const operation of ['preview', 'publish']) {
    const retired = await fetch(url + '/api/points/binding-import/' + operation, { method: 'POST', headers });
    assert.equal(retired.status, 404);
  }
  assert.equal((await upload(csv(next), 'points.csv', {})).status, 401);
  const login = await fetch(url + '/api/sessions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'control-viewer', password: 'ControlViewer2026!' }),
  });
  assert.equal(login.status, 204);
  const viewer = { Cookie: login.headers.get('set-cookie').split(';')[0] };
  assert.equal((await upload(csv(next), 'points.csv', viewer)).status, 403);
  const preview = await upload(csv(next));
  assert.equal(preview.status, 201);
  const previewResult = await preview.json();
  assert.equal(previewResult.status, 'preview');
  assert.equal(previewResult.valid, true);
  assert.equal(preview.headers.get('location'), '/api/point-binding-imports/' + previewResult.id);
  assert.equal(previewResult.rows[0].referencesPath, '/api/points/' + pointId + '/references');
  assert.equal(await current(), before);
  assert.equal((await apply(previewResult.id, {})).status, 401);
  assert.equal((await apply(previewResult.id, viewer)).status, 403);
  assert.equal((await apply(previewResult.id, headers, 'preview')).status, 400);
  assert.equal((await apply(crypto.randomUUID())).status, 404);
  assert.equal(await current(), before);
  const occupied = await create(csv('control-test-Run'));
  const rejected = await apply(occupied.id);
  assert.equal(rejected.status, 409);
  assert.equal((await rejected.json()).rows[0].error, 'addressInUse');
  const excel = await upload(workbook, 'points.xlsx');
  assert.equal(excel.status, 201);
  assert.equal((await excel.json()).rows[0].error, 'unsupportedPoint');
  assert.equal((await upload('invalid workbook', 'points.xlsx')).status, 400);
  const batch = await create(csv(next) + '00000000-0000-0000-0000-000000000001,before,after\r\n');
  assert.equal((await apply(batch.id)).status, 409);
  assert.equal(await current(), before);
  const applied = await apply(previewResult.id);
  assert.equal(applied.status, 200);
  const appliedResult = await applied.json();
  assert.equal(appliedResult.published, true);
  assert.equal(appliedResult.status, 'applied');
  assert.equal(await current(), next);
  assert.equal((await apply(previewResult.id)).status, 409);
  const stale = await create(csv(next));
  assert.equal((await apply(stale.id)).status, 409);
  const changes = await (await fetch(binding + '/changes', { headers })).json();
  assert.ok(changes.some(change => change.previousAddress === before && change.address === next && change.actor === 'admin'));
  console.log('PASS: point-management / two-stage CSV import, Excel preview, conflict and atomic rejection');
}

// 情境描述（bdd.mjs 自動載入；契約見 bdd.mjs 檔頭）
export const scenario = {
  name: 'point-binding-import',
  needs: ['acquisition', 'equipment-control'],
  order: 150,
  run: async ({ url, administrator, client }) => {
    await verifyPointBindingImport(client, url, administrator);
  },
};
