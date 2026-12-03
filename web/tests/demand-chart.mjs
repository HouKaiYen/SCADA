import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { DemandChart } = await server.ssrLoadModule('/src/DemandHistory.tsx');
  for (const count of [2, 3]) {
    const at = '2026-12-03T00:00:00Z';
    const stages = Array.from({ length: count }, (_, index) => ({
      shedAbove: (index + 1) * 100, restoreAtOrBelow: (index + 1) * 100 - 10,
    }));
    const events = stages.map((stage, index) => ({
      at, kilowatts: stage.shedAbove + 1, stage: index + 1, direction: 'shed', devices: ['fixture'],
    }));
    const replay = { stages, events, readings: [{ at, kilowatts: 350 }] };
    const html = renderToStaticMarkup(createElement(DemandChart, { replay }));
    assert.equal((html.match(/<line /g) ?? []).length, count * 2);
    assert.equal((html.match(/<circle /g) ?? []).length, count);
    for (const event of events) assert.match(html, new RegExp('第 ' + event.stage + ' 階段卸載'));
    assert.equal(html.includes('300 kW'), count === 3);
  }
  console.log('PASS: demand history displays the saved stages and events for two and three stages');
} finally {
  await server.close();
}
