import assert from 'node:assert/strict';
import { describeReliability, reliabilityState } from '../src/reliability-presentation.ts';

for (const [a, b, percent] of [[0, 0, 100], [90, 10, 90], [100, 0, 100], [0, 10, 0], [0.5, 0, 100]]) {
  const report = describeReliability(a * 3600, b * 3600, percent);
  assert.equal(report.percent, percent + '%');
  assert.equal(report.operatingHours, String(a));
  assert.equal(report.faultHours, String(b));
  assert.equal(report.noAccumulation, a + b === 0);
}
assert.equal(reliabilityState('faultAndMissing'), '故障且缺資料');
assert.equal(reliabilityState('missing'), '缺資料');
console.log('PASS: reliability-analysis / formula values, sub-hour and missing quality presentation');
