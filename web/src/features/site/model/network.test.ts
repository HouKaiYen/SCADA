import { expect, it } from 'vitest';
import { isNetwork } from './network';

it('只接受 /8 到 /32 的 IPv4 網段', () => {
  expect(
    ['192.168.1.0/24', '10.0.0.0/8', '192.168.1.20'].every(isNetwork),
  ).toBe(true);
  expect(
    ['192.168.1.300/24', '0.0.0.0/0', '192.168.1', 'abc'].some(isNetwork),
  ).toBe(false);
});
