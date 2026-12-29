import { expect, it } from 'vitest';
import { requestFileUrl } from './license-source';

it('申請檔位址帶隨身碟識別碼', () => {
  expect(requestFileUrl('ab12')).toBe('/api/licensing/request?driveId=ab12');
});
