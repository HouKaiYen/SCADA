import type { LicenseGrant } from '../model/license';

/** 預覽以瀏覽器保存；正式版由 /api/licensing 提供主機識別碼與授權狀態。 */
const grantKey = 'scada-preview-license';
const hostKey = 'scada-preview-host-id';

/** 預覽用的主機識別碼（64 碼十六進位，與後端格式相同）。 */
export function loadHostId(): string {
  const saved = localStorage.getItem(hostKey);
  if (saved && /^[0-9a-f]{64}$/.test(saved)) return saved;
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const id = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  localStorage.setItem(hostKey, id);
  return id;
}

export function loadGrant(): LicenseGrant | undefined {
  try {
    const value = JSON.parse(
      localStorage.getItem(grantKey) ?? 'null',
    ) as LicenseGrant | null;
    return value ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveGrant(grant: LicenseGrant | undefined) {
  if (grant) localStorage.setItem(grantKey, JSON.stringify(grant));
  else localStorage.removeItem(grantKey);
}

/** 讓瀏覽器下載文字檔。 */
export function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
