import { expect, it } from 'vitest';
import { hasSwitch } from './grants';

const grants = { fullAccess: false, subsystems: [], devices: [] };

it('開關權只給工程人員與另外授予的角色', () => {
  expect(hasSwitch(undefined, 'automationSwitch')).toBe(false);
  expect(hasSwitch(grants, 'automationSwitch')).toBe(false);
  expect(hasSwitch({ ...grants, fullAccess: true }, 'automationSwitch')).toBe(
    true,
  );
  const granted = { ...grants, switches: ['automationSwitch'] };
  expect(hasSwitch(granted, 'automationSwitch')).toBe(true);
  expect(hasSwitch(granted, 'loadSheddingSwitch')).toBe(false);
});
