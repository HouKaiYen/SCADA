/** IPv4 網段，例如 192.168.1.0/24；單一電腦可省略斜線。 */
export function isNetwork(text: string) {
  const match = /^(\d+)\.(\d+)\.(\d+)\.(\d+)(?:\/(\d+))?$/.exec(text);
  return (
    !!match &&
    match.slice(1, 5).every((part) => Number(part) <= 255) &&
    Number(match[5] ?? 32) <= 32 &&
    Number(match[5] ?? 32) >= 8
  );
}
