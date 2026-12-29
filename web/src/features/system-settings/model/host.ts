type Endpoint = {
  readonly scheme: string;
  readonly port: number;
  readonly internalAddresses: readonly string[];
};

/** 內網網址；https 使用 443 時省略連接埠。 */
export function internalUrls({ scheme, port, internalAddresses }: Endpoint) {
  const suffix = scheme === 'https' && port === 443 ? '' : `:${port}`;
  return internalAddresses.map((address) => `${scheme}://${address}${suffix}`);
}

/** 對外入口固定使用 https 443；沒有設定固定 IP 時為 undefined。 */
export const externalUrl = (address: string | null) =>
  address ? `https://${address}` : undefined;

/** 已執行時間，只顯示最大的兩個單位。 */
export function formatUptime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds / 60));
  const minutes = total % 60;
  const hours = Math.floor(total / 60) % 24;
  const days = Math.floor(total / 1440);
  if (days) return `${days} 天 ${hours} 小時`;
  return hours ? `${hours} 小時 ${minutes} 分` : `${minutes} 分`;
}
