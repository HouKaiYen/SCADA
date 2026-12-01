import assert from 'node:assert/strict';
import { chooseAlarmDestination, destinationForAlarm } from '../src/alarm-navigation.ts';

const pointId = '4798857a-5aaf-4f3f-8292-5c05d0ccb0ee';
const camera = {
  id: 'acbeda20-cc4f-48e6-851f-263330f392ed', priority: 5,
  raisedAt: '2026-12-02T10:00:00Z', recoveredAt: null,
  pagePath: '/events/lobby', triggeredPointIds: [pointId],
};
const graphic = {
  id: '746382fe-2337-485e-9fe0-509a7e27e97f', priority: 1,
  raisedAt: '2026-12-02T09:00:00Z', recoveredAt: null,
  pagePath: '/graphics/3f', triggeredPointIds: [pointId],
};
const sameLevel = { ...graphic, priority: 5 };

assert.equal(chooseAlarmDestination([graphic, camera], new Set())?.id, camera.id);
assert.equal(chooseAlarmDestination([camera, sameLevel], new Set())?.id, sameLevel.id);
assert.equal(chooseAlarmDestination([graphic, camera], new Set([camera.id])), null);
assert.equal(chooseAlarmDestination([graphic, camera], new Set([camera.id]), camera.id), null);
assert.equal(chooseAlarmDestination([graphic, camera], new Set(), camera.id), null);
assert.equal(chooseAlarmDestination([graphic, camera], new Set([graphic.id]), graphic.id)?.id, camera.id);
assert.equal(chooseAlarmDestination([graphic, { ...camera, recoveredAt: camera.raisedAt }], new Set([camera.id]))?.id, graphic.id);
assert.equal(destinationForAlarm(camera), '/events/' + camera.id);
assert.equal(destinationForAlarm(graphic), '/graphics/3f?point=' + pointId);
assert.equal(destinationForAlarm({ ...graphic, pagePath: '//other.invalid/' }), null);
console.log('PASS: alarm-management / priority, FIFO, active guard, camera route and point location');
