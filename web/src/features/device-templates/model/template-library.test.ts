import { expect, it } from 'vitest';
import { freeTemplateName } from './template-library';

it('重名時依序加上編號', () => {
  const existing = [{ name: '電表' }, { name: '電表 (2)' }];
  expect(freeTemplateName('水表', existing)).toBe('水表');
  expect(freeTemplateName(' 電表 ', existing)).toBe('電表 (3)');
});
